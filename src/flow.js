const path=require('node:path')
const {parseCache}=require('./document')
const {preview}=require('./preview')

// A path-local set detects cycles without conflating repeated calls with different inputs.
async function buildFlow(doc,result,resolve,active=()=>true) {
  const pathKeys=new Set(), sources=[], revisions=new Map()
  const parse=parseCache()
  const deadline=Date.now()+6000
  let remaining=32,limited=false
  function validate(){
    for(const [file,version] of revisions){
      if(file.isClosed || file.version!==version) throw Error('Source changed. Explain again to refresh the flow.')
    }
  }
  async function visit(file,r,depth,via){
    const id=file.uri.toString()+'#'+r.definition
    const node={title:r.title,inputs:r.inputs,via,children:[],value:r.preview?.predicted}
    if(pathKeys.has(id)) return {...node,value:undefined,reason:'Recursive call'}
    pathKeys.add(id)
    if(!revisions.has(file)) revisions.set(file,file.version)
    validate()
    const offset=r.definition??r.range.from
    node.file=path.basename(file.fileName)
    if(!r.flowArgs || r.flowArgs.unknown) node.inputs=node.inputs.map(label=>label+' · unknown')
    node.line=file.positionAt(offset).line+1
    node.index=sources.push({file,offset})-1
    node.fallback=r.notes.some(note=>note.startsWith('Matched a nearby'))
    node.expression=r.returns?.join(' or ') || r.steps.filter(step=>step.label.trim().startsWith('Return ')).map(step=>step.label.trim().slice(7)).slice(0,3).join(' or ')
    const calls=(r.calls||[]).map(c=>({...c})).sort((a,b)=>a.end-b.end)
    if(r.omitted) limited=true
    const returns=new Map()
    let source,fn
    if(r.flowArgs && (r.flowArgs.unknown || !r.inputs.length && !r.title.endsWith('()'))) node.unknownArgs=true
    if(calls.length && r.definition!==undefined && r.flowArgs && !r.notes.some(n=>n.startsWith('Incomplete syntax'))){
      source=file.getText()
      fn=parse(file,source).resolveInner(r.definition,1)
      while(fn && fn.name!=='FunctionDefinition') fn=fn.parent
    }
    for(const call of calls){
      if(!active()) throw Error('Call flow superseded.')
      if(depth>=7||remaining<=1||Date.now()>=deadline){limited=true;break}
      remaining--
      // Yield between lookups so a new selection or a closed panel can cancel this work.
      await new Promise(done=>setImmediate(done))
      if(!active()) throw Error('Call flow superseded.')
      const next=await resolve(file,call.offset,call.offset,call.known,parse)
      validate()
      if(!active()) throw Error('Call flow superseded.')
      if(next.result.definition===undefined){
        node.children.push({title:call.label,children:[],inputs:[],reason:'No unique Python definition'})
        continue
      }
      const child=await visit(next.doc,next.result,depth+1,call.label)
      node.children.push(child)
      if(fn && child.value!==undefined){
        returns.set(call.offset,child.value)
        // Replay only integer operations in the caller. Later arguments may use this result.
        const updated=preview(fn,source,r.flowArgs,calls,returns)
        if(updated) node.value=updated.predicted
      }
    }
    pathKeys.delete(id)
    return node
  }
  try{
    const root=await visit(doc,result,0)
    validate()
    return {root,sources,validate,limited,includes:file=>revisions.has(file)}
  }finally{
    parse.clear()
  }
}
module.exports={buildFlow}
