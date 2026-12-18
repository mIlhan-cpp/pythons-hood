const {parsePython}=require('./parse')

// A conservative fallback for sibling files when there is no definition provider.
function sibling(tree, target, text) {
  const [root,member,extra]=text(target).split('.')
  if(extra || !/^\w+$/.test(root)) return
  let match
  for(const node of tree.topNode.getChildren('ImportStatement')){
    if(node.from>=target.from) break
    const from=/^from ([a-zA-Z_]\w*) import (\w+)(?: as (\w+))?$/.exec(text(node))
    const mod=/^import ([a-zA-Z_]\w*)(?: as (\w+))?$/.exec(text(node))
    let candidate
    if(from && !member && (from[3]||from[2])===root) candidate={file:from[1]+'.py',name:from[2]}
    if(mod && member && (mod[2]||mod[1])===root) candidate={file:mod[1]+'.py',name:member}
    if(candidate && match) return
    if(candidate) match=candidate
  }
  if(!match) return
  let hidden=false
  tree.iterate({to:target.from,enter(n){
    if(n.name!=='VariableName'||n.from>=target.from||text(n)!==root) return
    const parent=n.node.parent
    if(parent.name==='ImportStatement'||parent.name==='CallExpression'&&parent.firstChild.from===n.from||
       parent.name==='MemberExpression'&&parent.firstChild.from===n.from) return
    hidden=true
  }})
  if(!hidden) return match
}

function definitionAt(source,name,tree=parsePython(source)){
  const functions=tree.topNode.getChildren('FunctionDefinition').filter(fn=>{
    const key=fn.getChild('VariableName')
    return key && source.slice(key.from,key.to)===name
  })
  if(functions.length===1) return functions[0].from
}

function inspectRange(tree,fn,first,last,text){
  let scope=fn||first.parent
  while(scope && !['ClassDefinition','FunctionDefinition'].includes(scope.name)) scope=scope.parent
  const calls=[]
  let omitted=false
  const from=fn?.getChild('Body')?.from ?? first.from
  const to=fn?.to ?? last.to
  tree.iterate({from,to,enter(n){
    if(n.from<from||n.to>to) return
    if(['FunctionDefinition','ClassDefinition','LambdaExpression'].includes(n.name)) return false
    if(n.name!=='CallExpression') return
    if(calls.length>=8){ omitted=true; return false }
    const call=n.node
    if(['VariableName','MemberExpression'].includes(call.firstChild.name))
      calls.push({offset:call.from,end:call.to,label:text(call)})
    else omitted=true
  }})
  return {calls,omitted,range:{from:fn?.from??from,to,
    scope:scope?.parent?.name==='DecoratedStatement'?scope.parent.from:scope?.from??0,
    name:scope?text(scope.getChild('VariableName')):''}}
}
module.exports={sibling,definitionAt,inspectRange}
