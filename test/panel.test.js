const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const Module=require('node:module')

test('panel follows two links, compiles, goes back and blocks stale clicks',async()=>{
  let receive,warning,run,change,jump,posted
  const uri=file=>({path:file,scheme:'file',toString:()=>file})
  const docs=new Map()
  function open(u){
    const src=fs.readFileSync(u.path,'utf8')
    if(!docs.has(u.path)) docs.set(u.path,{
      uri:u,fileName:u.path,languageId:'python',version:1,
      positionAt:x=>({line:src.slice(0,x).split('\n').length-1}),
      offsetAt:x=>x,lineAt:()=>({range:{end:src.length}}),getText:()=>src
    })
    return docs.get(u.path)
  }
  const doc=open(uri(path.resolve('examples/checkout.py')))
  const start=doc.getText().indexOf('checkout(3)')
  const webview={postMessage:msg=>{posted=msg},onDidReceiveMessage:f=>{receive=f;return {dispose(){}}}}
  const v={
    commands:{registerCommand:(name,callback)=>{if(name==='pyhood.explain') run=callback},executeCommand:async()=>[]},
    workspace:{isTrusted:true,onDidChangeTextDocument:fn=>{change=fn;return {dispose(){}}},openTextDocument:open,fs:{stat:u=>fs.statSync(u.path)},getConfiguration:()=>({inspect:()=>({globalValue:process.env.TEST_PYTHON})})},
    Uri:{joinPath:(u,...p)=>uri(path.join(u.path,...p))},
    Range:class {constructor(start){this.start=start}},ViewColumn:{},ProgressLocation:{},
    window:{
      activeTextEditor:{document:doc,selection:{start,end:start},selections:[{}]},
      createWebviewPanel:()=>({webview,reveal(){},onDidDispose(){}}),
      showTextDocument:(doc,opts)=>{jump=opts.selection.start.line},showWarningMessage:s=>{warning=s},withProgress:(_,callback)=>callback()
    }
  }
  const load=Module._load
  try{
    Module._load=function(id,...rest){return id==='vscode'?v:load.call(this,id,...rest)}
    require('../src/extension').activate({subscriptions:[]})
  } finally { Module._load=load }
  v.window.visibleTextEditors=[v.window.activeTextEditor]
  await run()
  await receive('origin')
  assert.equal(jump,3)
  assert.match(webview.html,/calculate\(count\)/)
  assert.match(webview.html,/Show call flow/)
  await receive('flow')
  assert.match(webview.html,/pricing.py · L4/)
  assert.match(webview.html,/discounts.py · L1/)
  assert.equal(webview.html.match(/<strong>34<\/strong>/g)?.length,3)
  await receive({call:0})
  assert.match(webview.html,/pricing.py/)
  await receive({call:0})
  assert.match(webview.html,/discounts.py/)
  assert.match(webview.html,/>34</)
  await receive('bytecode')
  assert.match(webview.html,/RETURN_VALUE/)
  await receive('back')
  assert.match(webview.html,/pricing.py/)
  await receive('back')
  assert.match(webview.html,/checkout.py/)
  change({document:docs.get(path.resolve('examples/pricing.py')),contentChanges:[{}]})
  assert.equal(posted,'stale')
  await receive('refresh')
  assert.match(webview.html,/Show call flow/)
  v.window.activeTextEditor.selection={start:doc.getText().indexOf('checkout(3)'),end:doc.getText().length}
  doc.version++
  await receive({call:0})
  assert.match(warning,/Source changed/)
})
