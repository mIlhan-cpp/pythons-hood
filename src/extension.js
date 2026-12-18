const {read,analyzeDocument,parseCache}=require('./document')
const {buildFlow}=require('./flow')
const {disassemble}=require('./bytecode')
const {definitionAt}=require('./calls')
const v=require('vscode')
const path=require('node:path')
const {analyze,LIMIT}=require('./analyze')
const {explainAI,MAX_INPUT}=require('./ai')
const {render}=require('./view')
const secret='pyhood.openrouter'
let panel, listener, generation=0, request=0
const recent=parseCache(1)

async function manage(context) {
  if(await context.secrets.get(secret)){
    const action=await v.window.showQuickPick(['Replace key','Remove key'],{title:'OpenRouter API key'})
    if(!action) return
    if(action==='Remove key'){
      await context.secrets.delete(secret)
      v.window.showInformationMessage('OpenRouter key removed.')
      return
    }
  }
  const key=(await v.window.showInputBox({password:true,title:'Optional AI · OpenRouter',prompt:'Paste your API key from openrouter.ai/keys. VS Code stores it securely.',ignoreFocusOut:true}))?.trim()
  if(key){
    await context.secrets.store(secret,key)
    return key
  }
}
function snippet(editor){
  return {doc:editor.document,version:editor.document.version,selection:editor.selection,column:editor.viewColumn}
}
function check(s) {
  if(s.doc.isClosed || s.doc.version!==s.version) throw Error('Source changed. Explain the selection again.')
}
function show(context,s,doc,result,history=[]) {
  if(!panel){
    panel=v.window.createWebviewPanel('pyhood','Python’s Hood',{viewColumn:v.ViewColumn.Beside,preserveFocus:true},{enableScripts:true,localResourceRoots:[]})
    panel.onDidDispose(()=>{recent.clear();listener?.dispose();listener=panel=undefined;generation++;request++})
    // The panel owns its event listeners and disposes them when closed.
  }else panel.reveal(panel.viewColumn,true)
  const version=doc.version
  const current={doc,version,result}
  const session=++generation
  const line=x=>doc.positionAt(x).line+1
  let stale=false
  const invalidate=()=>{
    recent.clear()
    stale=true
    if(session===generation) panel.webview.postMessage?.('stale')
  }
  const draw=()=>{
    if(session!==generation) return
    panel.webview.html=render(result,path.basename(doc.fileName),line,v.workspace.isTrusted,
      history.map(h=>path.basename(h.doc.fileName)+' · '+h.result.title),stale)
  }
  listener?.dispose()
  draw()
  const changes=v.workspace.onDidChangeTextDocument?.(event=>{
    if(stale || !event.contentChanges.length) return
    if(event.document===s.doc || event.document===doc || result.flow?.includes(event.document) ||
       history.some(h=>h.doc===event.document||h.result.flow?.includes(event.document))) invalidate()
  })
  const messages=panel.webview.onDidReceiveMessage(safe(async msg=>{
    if(session!==generation) return
    if(msg==='refresh'){
      const editor=v.window.visibleTextEditors?.find(e=>e.document===s.doc)
      if(!editor) throw Error('Open your Python file and run Explain Python Selection.')
      return explain(context,snippet(editor))
    }
    if(stale) throw Error('Source changed. Explain the selection again.')
    if(msg==='ai'){
      result.more=true
      return ai(context,s,[...history,current])
    }
    if(msg==='back' && history.length){
      const parent=history.at(-1)
      check(parent)
      return show(context,s,parent.doc,parent.result,history.slice(0,-1))
    }
    check(current)
    if(result.busy) return
    if(msg==='flow' && v.workspace.isTrusted && result.calls?.length){
      result.busy=true
      try{
        result.flow=await v.window.withProgress({location:v.ProgressLocation.Window,title:'Following Python calls…'},
          ()=>buildFlow(doc,result,resolve,()=>session===generation && !stale))
        check(current)
        draw()
      }catch(error){
        if(session===generation && !stale){draw();throw error}
      }finally{result.busy=false}
      return
    }
    if(Number.isInteger(msg?.source) && result.flow?.sources[msg.source]){
      result.flow.validate()
      const {file,offset}=result.flow.sources[msg.source]
      const at=file.positionAt(offset)
      return v.window.showTextDocument(file,{viewColumn:s.column,selection:new v.Range(at,at),preview:false})
    }
    if(msg==='bytecode' && v.workspace.isTrusted && result.range){
      const {from,to,scope,name}=result.range
      const python=v.workspace.getConfiguration('pyhood').inspect('pythonPath')?.globalValue
      result.busy=true
      try{
        result.bytecode=await v.window.withProgress({location:v.ProgressLocation.Window,title:'Reading bytecode…'},
          ()=>disassemble({source:read(doc),line:line(scope),name,start:line(from),end:line(Math.max(from,to-1))},python))
      }finally{result.busy=false}
      check(current)
      draw()
      return
    }
    if(Number.isInteger(msg?.call) && result.calls?.[msg.call]){
      if(history.length>=7) throw Error('Eight levels open. Go back or start a new explanation.')
      const call=result.calls[msg.call]
      const next=await resolve(doc,call.offset,call.offset,call.known)
      if(session!==generation) return
      check(current)
      if(next.result.definition===undefined){
        v.window.showInformationMessage(next.result.lookup?'No single Python definition found for '+call.label:next.result.summary)
        return
      }
      if([...history,current].some(h=>h.doc.uri.toString()===next.doc.uri.toString() &&
        h.result.definition===next.result.definition)) throw Error('This call returns to a function already in the path.')
      result.more=true
      if(call.known?.size) next.result.notes.push('Inputs may include values inferred from the caller. No code was run.')
      next.result.caller=path.basename(doc.fileName)+' · L'+line(call.offset)+' · '+call.label
      return show(context,s,next.doc,next.result,[...history,current])
    }
    let offset
    if(msg==='origin') offset=result.definition??result.range?.from??result.origin??result.steps[0]?.from
    if(Number.isInteger(msg)) offset=result.steps[msg]?.from
    if(Number.isInteger(msg?.risk)) offset=result.risks?.[msg.risk]?.from
    if(Number.isInteger(msg?.highlight)) offset=result.highlights?.[msg.highlight]?.from
    if(!Number.isInteger(offset)) return
    const at=doc.positionAt(offset)
    await v.window.showTextDocument(doc,{viewColumn:s.column,selection:new v.Range(at,at),preview:false})
  }))
  listener={dispose(){changes?.dispose();messages.dispose()}}
}
async function ai(context,s,history=[]){
  if(!v.workspace.isTrusted) throw Error('AI is disabled in Restricted Mode.')
  check(s)
  const {doc,selection}=s
  const code=selection.isEmpty?doc.lineAt(selection.active.line).text:doc.getText(selection)
  if(!code.trim()||code.length>MAX_INPUT) throw Error('Select 1 to 1,200 characters for AI.')
  const id=generation
  const key=await context.secrets.get(secret)||await manage(context)
  if(!key) return
  const ok=await v.window.showWarningMessage('Send this code to OpenRouter and a free model provider?',{
    modal:true,detail:'Check for secrets. Provider data policies vary. Only the code below and a short instruction will be sent.\n\n'+code
  },'Send once')
  if(!ok||id!==generation) return
  check(s)
  const summary=await v.window.withProgress({location:v.ProgressLocation.Notification,title:'Explaining with OpenRouter…'},()=>explainAI(code,key))
  check(s)
  if(id===generation) show(context,s,doc,{title:'AI explanation',summary,ai:true,steps:[],inputs:[],notes:[]},history)
}
async function follow(doc,lookup,cache){
  let timer,locations
  try {
    locations=await Promise.race([
      v.commands.executeCommand('vscode.executeDefinitionProvider',doc.uri,doc.positionAt(lookup.offset)),
      new Promise(resolve=>{timer=setTimeout(resolve,1200)})
    ])
  }catch{ /* The optional provider may be unavailable. */ }
  finally{clearTimeout(timer)}
  if(locations?.length>1) return
  try{
    const loc=locations?.[0]
    let uri=loc?.targetUri||loc?.uri
    if(!uri && lookup.sibling && doc.uri.scheme==='file'){
      uri=v.Uri.joinPath(doc.uri,'..',lookup.sibling.file)
    }
    if(uri?.scheme!=='file'||!uri.path.endsWith('.py')||(await v.workspace.fs.stat(uri)).size>LIMIT) return
    const target=await v.workspace.openTextDocument(uri)
    const source=read(target)
    const tree=cache?.(target,source)
    const at=loc?target.offsetAt((loc.targetSelectionRange||loc.targetRange||loc.range).start)
      :definitionAt(source,lookup.sibling.name,tree)
    if(at===undefined) return
    const result=analyze(source,at,at,lookup.args,undefined,tree)
    if(result.definition===undefined) return
    if(!loc) result.notes.push('Matched a nearby file by import name. Runtime imports may differ.')
    return {doc:target,result}
  }catch{ /* Missing or unreadable files keep the caller visible. */ }
}
async function resolve(doc,start,end,known,cache=recent){
  const result=analyzeDocument(doc,start,end,known,cache)
  if(v.workspace.isTrusted && result.lookup && !result.partial){
    const found=await follow(doc,result.lookup,cache)
    if(found){
      found.result.caller=path.basename(doc.fileName)+' · L'+(doc.positionAt(result.lookup.offset).line+1)+' · '+result.title
      return found
    }
  }
  return {doc,result}
}
async function explain(context,s){
  const id=++request
  const {doc,selection}=s
  const found=await resolve(doc,doc.offsetAt(selection.start),doc.offsetAt(selection.end))
  if(id!==request) return
  check(s)
  show(context,s,found.doc,found.result)
}
function safe(fn){
  return async (...args)=>{
    try{await fn(...args)}catch(e){
      v.window.showWarningMessage(e.name==='TimeoutError'?'Request timed out. Try again later.':e.message||'Unable to explain this selection.')
    }
  }
}
exports.deactivate=()=>{recent.clear();panel?.dispose()}
exports.activate=context=>{
  for(const [name,fn] of Object.entries({explain,ai,key:manage})){
    context.subscriptions.push(v.commands.registerCommand('pyhood.'+name,safe(async()=>{
      if(fn===manage) return manage(context)
      const editor=v.window.activeTextEditor
      if(editor?.document.languageId!=='python') throw Error('Open a Python file first.')
      if(editor.selections.length>1) throw Error('Select one continuous range.')
      await fn(context,snippet(editor))
    })))
  }
}
