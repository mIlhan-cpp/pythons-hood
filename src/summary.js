// Look at the whole selected scope even if the line-by-line walkthrough is capped.
const boundaries = new Set(['FunctionDefinition','ClassDefinition','LambdaExpression','DecoratedStatement'])
const mutations = new Set(['append','extend','insert','update','remove','discard','add','pop','clear','sort','reverse','setdefault'])
const fileMethods = new Map([
  ['read_text','read text'],['read_bytes','read bytes'],['write_text','write text'],
  ['write_bytes','write bytes'],['write','write data'],['writelines','write lines'],
  ['unlink','remove a file']
])
const shorten = (s,max=200) => s.length>max ? s.slice(0,max-1)+'…' : s

// Recognize small, exact shapes. Extra loop statements invalidate these shortcuts.
function loopSummary(list,{text,statements,returned}){
  const loop=list.at(-2),last=list.at(-1)
  if(loop?.name!=='ForStatement'||last?.name!=='ReturnStatement'||loop.getChildren('Body').length!==1) return
  const target=loop.firstChild.nextSibling
  if(target?.name!=='VariableName'||target.nextSibling?.name!=='in') return
  const iterable=target.nextSibling.nextSibling
  if(iterable?.nextSibling?.name!=='Body') return
  const body=statements(loop.lastChild)
  if(body.length!==1) return
  const step=body[0]
  if(list.length===3 && step.name==='UpdateStatement' && text(step.firstChild.nextSibling)==='+='){
    const init=list[0],name=text(step.firstChild)
    if(init.name==='AssignStatement' && init.firstChild.name==='VariableName' && text(init.firstChild)===name &&
        text(init.lastChild)==='0' && returned(last)===name && text(target)!==name)
      return 'Adds '+text(step.lastChild)+' for each '+text(target)+' in '+text(iterable)+' and returns the total.'
  }
  if(list.length===2 && step.name==='IfStatement' && step.getChildren('Body').length===1 && returned(last)==='None'){
    const match=statements(step.lastChild)
    if(match.length===1 && match[0].name==='ReturnStatement' && returned(match[0])===text(target))
      return 'Returns the first '+text(target)+' in '+text(iterable)+' where '+text(step.firstChild.nextSibling)+' is true, or None if nothing matches.'
  }
}

// Follow direct local assignments backwards. Leave branches and arbitrary calls symbolic.
function returnSource(list,{text,describe}){
  const last=list.at(-1)
  if(last?.name!=='ReturnStatement'||last.lastChild?.name!=='VariableName'||
      last.firstChild.nextSibling?.from!==last.lastChild.from) return
  const key=text(last.lastChild)
  for(let i=list.length-2;i>=0;i--){
    const item=list[i]
    if(item.name==='ExpressionStatement') continue
    if(item.name!=='AssignStatement'||item.firstChild.name!=='VariableName'||
        item.firstChild.nextSibling?.name!=='AssignOp'||item.firstChild.nextSibling.nextSibling?.to!==item.lastChild.to) return
    if(text(item.firstChild)!==key) continue
    const rhs=item.lastChild
    const previous=list[i-1]
    const arg=rhs.name==='CallExpression' && rhs.lastChild?.getChildren('VariableName')[0]
    if(arg && arg.nextSibling?.name!=='AssignOp' && previous?.name==='AssignStatement' && text(previous.firstChild)===text(arg) &&
        previous.lastChild.name==='CallExpression'){
      return 'Passes the result of '+text(previous.lastChild)+' to '+text(rhs.firstChild)+' and returns '+key+'.'
    }
    return rhs.name==='CallExpression' ? 'Calls '+text(rhs)+' and returns the result as '+key+'.' : 'Returns '+key+', set to '+describe(rhs)+'.'
  }
}
// Some libraries supply documentation through a decorator. Only quote a
// literal summary, never evaluate the decorator or interpolate its template.
function decoratorSummary(fn,text){
  if(fn.parent?.name!=='DecoratedStatement') return
  const cursor=fn.parent.cursor()
  while(cursor.next() && cursor.from<fn.from){
    if(cursor.name!=='VariableName'||text(cursor)!=='summary') continue
    const key=cursor.node, op=key.nextSibling, value=op?.nextSibling
    if(key.parent?.name!=='ArgList'||op?.name!=='AssignOp'||value?.name!=='String') continue
    const match=/^(['"])([^'"\n]{1,140})\1$/.exec(text(value))
    if(match) return match[2]
  }
}

function summarize(tree,source,fn,selection,tools) {
  const {text,returned,describe,statements}=tools
  const body=fn?.getChild('Body')
  let list=body?statements(body):selection
  const first=list[0]
  const last=list.at(-1)
  const facts={highlights:[],risks:[],returns:[]}
  if(!first) { facts.brief='No statements to explain.'; return facts }
  if(fn && first.name==='ExpressionStatement' && first.firstChild?.name==='String'){
    const raw=source.slice(first.firstChild.from,first.firstChild.to)
    facts.docstring=shorten(raw.replace(/^[ru]?("""|'''|"|')([\s\S]*)\1$/i,'$2').trim(),1200)
    list=list.slice(1)
  }
  if(fn && !facts.docstring) facts.decoratorSummary=decoratorSummary(fn,text)
  const params=new Set(fn?.getChild('ParamList')?.getChildren('VariableName').filter(n=>n.prevSibling?.name!=='AssignOp').map(text))
  const risks=new Map()
  let firstCall,loop,guard,ending,yielded,returns=0
  const remember=(node,label)=>({from:node.from,label:shorten(label,130)})
  function risk(kind,node,label){
    if(!risks.has(kind)) risks.set(kind,remember(node,label))
  }
  tree.iterate({from:first.from,to:last.to,enter(cursor){
    if(cursor.from<first.from || cursor.to>last.to) return
    if(boundaries.has(cursor.name)) return false
    if(!['ForStatement','WhileStatement','IfStatement','YieldStatement','ReturnStatement','RaiseStatement',
        'AssignStatement','UpdateStatement','CallExpression'].includes(cursor.name)) return
    const n=cursor.node
    switch(n.name){
      case 'ForStatement': case 'WhileStatement':
        loop ||= remember(n,text(n).split(':')[0])
        break
      case 'IfStatement':
        guard ||= remember(n,'Check '+text(n.firstChild.nextSibling))
        break
      case 'YieldStatement':
        yielded ||= remember(n,text(n))
        break
      case 'ReturnStatement':
        returns++
        ending=remember(n,'Return '+returned(n))
        if(facts.returns.length<3) facts.returns.push(returned(n))
        break
      case 'RaiseStatement': {
        const expr=n.firstChild.nextSibling
        const reason=expr?.name==='CallExpression'?text(expr.firstChild):text(expr)
        const guards=[]
        for(let block=n.parent;block?.parent?.name==='IfStatement';block=block.parent.parent){
          const branch=block.parent
          if(branch.getChild('Body')?.from!==block.from) break
          guards.unshift(text(branch.firstChild.nextSibling))
        }
        const when=guards.length?' when '+(guards.length===1?guards[0]:'('+guards.join(') and (')+')'):''
        risk('error',n,reason?'May raise '+reason+when:'May re-raise the current error')
        break
      }
      case 'AssignStatement': case 'UpdateStatement':
        if(n.firstChild?.name==='MemberExpression') risk('change',n,'May change '+text(n.firstChild))
        break
      case 'CallExpression': {
        const target=text(n.firstChild)
        if(n.parent?.name!=='RaiseStatement') firstCall ||= remember(n,'Call '+text(n))
        if(n.firstChild.name!=='MemberExpression') break
        const method=text(n.firstChild.lastChild)
        const receiver=text(n.firstChild.firstChild)
        if(mutations.has(method) && params.has(receiver)) risk('change',n,'May change '+receiver+' through '+method+'()')
        if(fileMethods.has(method)) risk('io',n,'May '+fileMethods.get(method)+' via '+target+'()')
        break
      }
    }
  }})
  facts.risks=[...risks.values()]
  const lastStep=last.name==='ReturnStatement'?ending:undefined
  const highlights=[loop,guard,firstCall,yielded,ending].filter(Boolean)
  if(highlights.length>3) highlights.splice(2,highlights.length-3)
  facts.highlights=highlights.sort((a,b)=>a.from-b.from)
  if(!fn){
    if(selection.length===1){
      const inner=statements(first.getChild('Body'))
      const task=inner[0]
      const action=inner.length===1 && task.name==='ReturnStatement' ? 'returns '+returned(task) :
        inner.length===1 && task.name==='ExpressionStatement' && task.firstChild?.name==='CallExpression'
          ? 'calls '+text(task.firstChild) : 'runs this block'
      if(first.name==='IfStatement') facts.brief='If '+text(first.firstChild.nextSibling)+' is true, Python '+action+'.'
      if(first.name==='ForStatement' && loop) facts.brief='For each '+loop.label.replace(/^for /,'')+', Python '+action+'.'
      if(first.name==='WhileStatement') facts.brief='While '+text(first.firstChild.nextSibling)+' is true, Python '+action+'.'
      if(first.name==='WithStatement') facts.brief='Uses '+text(first.firstChild.nextSibling)+' as a context manager and exits the context after the block.'
      if(first.name==='TryStatement') facts.brief='Runs the protected block and handles errors or cleanup according to the following clauses.'
    }
    if(selection.length>1){
      const defined=list.filter(n=>n.name==='FunctionDefinition'||n.name==='ClassDefinition')
      if(defined.length) facts.brief='Defines '+defined.slice(0,3).map(n=>text(n.getChild('VariableName'))).join(', ')+
        (defined.length>3?' and '+(defined.length-3)+' more':'')+'. Select one name to see its behavior.'
      else if(lastStep) facts.brief='This block ends by returning '+returned(last)+'.'
      else if(last.name==='AssignStatement' && last.firstChild.name==='VariableName')
        facts.brief='The last step stores '+describe(last.lastChild)+' in '+text(last.firstChild)+'.'
      else if(last.name==='ExpressionStatement' && last.firstChild?.name==='CallExpression')
        facts.brief='The last step calls '+text(last.firstChild)+'.'
    }
    return facts
  }
  const isAsync=fn.firstChild?.name==='async'
  const simpleLoop=loopSummary(list,tools)
  if(yielded) facts.brief='Creates '+(isAsync?'an async generator':'a generator')+' that yields values as you iterate.'
  else if(simpleLoop) facts.brief=simpleLoop
  else if(returns>1){
    // A common ending is "if not flag: return result", then one update
    // followed by "return None". Earlier returns invalidate this shortcut.
    const update=list.at(-2)
    const call=update?.name==='ExpressionStatement' && update.firstChild?.name==='CallExpression'
    const branch=returns===2 && lastStep ? list.at(call?-3:-2) : list[0]
    const early=branch?.name==='IfStatement'?statements(branch.getChild('Body')):[]
    const otherwise=branch?.name==='IfStatement' && branch.getChild('else') ? statements(branch.lastChild) : []
    if(list.length===1 && early.length===1 && early[0].name==='ReturnStatement' &&
       otherwise.length===1 && otherwise[0].name==='ReturnStatement' && branch.getChildren('Body').length===2)
      facts.brief='Returns '+returned(early[0])+' when '+text(branch.firstChild.nextSibling)+'. Otherwise it returns '+returned(otherwise[0])+'.'
    else if(returns===2 && early.length===1 && early[0].name==='ReturnStatement' &&
       lastStep && branch.getChildren('Body').length===1){
      const condition=text(branch.firstChild.nextSibling)
      const action=call?'calls '+text(update.firstChild)+' and ':''
      facts.brief='Returns '+returned(early[0])+' when '+condition+'. Otherwise it '+action+'returns '+returned(last)+'.'
    }
    else facts.brief='Has '+returns+' return paths. Possible results include '+[...new Set(facts.returns)].join(' or ')+'.'
  } else if(lastStep) {
    const previous=list.at(-2)
    const expr=last.lastChild
    const assignment=previous?.name==='AssignStatement' && previous.getChild('AssignOp') &&
      previous.firstChild.name==='VariableName' && previous.firstChild.nextSibling.name==='AssignOp' &&
      previous.firstChild.nextSibling.nextSibling?.to===previous.lastChild.to
    const sourceSummary=returnSource(list,tools)
    if(expr.name==='CallExpression' && text(expr).length>100 && last.firstChild.nextSibling?.from===expr.from){
      const callee=text(expr.firstChild)
      const imported=previous?.name==='ImportStatement' && /^from ([\w.]+) import (\w+)$/.exec(text(previous))
      const origin=imported && imported[2]===callee?' from '+imported[1]:''
      facts.brief='Calls '+callee+'()'+origin+' and returns its result.'
    }
    else if(sourceSummary) facts.brief=sourceSummary
    else if(expr.name==='CallExpression' && assignment && expr.lastChild.getChildren('VariableName').some(arg=>text(arg)===text(previous.firstChild)))
      facts.brief='Sets '+text(previous.firstChild)+' to '+describe(previous.lastChild)+' and returns '+text(expr)+'.'
    else if(assignment && expr.name==='BinaryExpression')
      facts.brief='Sets '+text(previous.firstChild)+' to '+describe(previous.lastChild)+' and returns '+describe(expr)+'.'
    else facts.brief='Returns '+returned(last)+'.'
  } else if(returns) facts.brief='Can return '+facts.returns[0]+'. Reaching the end without a return gives None.'
  else if(last.name==='RaiseStatement') facts.brief='Ends by raising an error.'
  else if(list.length===1 && (last.name==='PassStatement'||text(last)==='...')) facts.brief='This definition has no implementation to explain.'
  else if(firstCall) facts.brief='Includes a call to '+firstCall.label.slice(5)+'. A normal exit returns None.'
  else facts.brief='No explicit return. A normal exit returns None.'

  facts.brief=shorten(facts.brief)
  return facts
}
module.exports={summarize}
