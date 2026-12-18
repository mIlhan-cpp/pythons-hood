const {summarize}=require('./summary')
const {sibling,inspectRange}=require('./calls')
const {preview}=require('./preview')
const {reference}=require('./library')
const {parsePython}=require('./parse')

const LIMIT = 256 * 1024
function children(n) {
  const out = []
  for (let c = n?.firstChild; c; c = c.nextSibling) out.push(c)
  return out
}
function ancestor(n, ...names) {
  for (; n; n = n.parent) if (names.includes(n.name)) return n
}
const statements = n => children(n).filter(c => /Statement$|Definition$/.test(c.name))
const clip = s => s.length > 150 ? s.slice(0,147) + '…' : s

// Match only an empty list, one guarded append and a return of that list.
function filtered(body, text) {
  const [init, loop, ret, extra] = statements(body)
  if (extra || init?.name !== 'AssignStatement' || loop?.name !== 'ForStatement' ||
      ret?.name !== 'ReturnStatement' || init.firstChild.name !== 'VariableName' ||
      text(init.lastChild) !== '[]' || children(init).length !== 3) return
  const name = text(init.firstChild)
  const parts = children(loop)
  if (parts.length !== 5 || parts[1].name !== 'VariableName' || text(parts[1]) === name ||
      text(ret) !== 'return ' + name) return
  const [guard, more] = statements(loop.lastChild)
  if (more || guard?.name !== 'IfStatement' || children(guard).length !== 3) return
  const [action, other] = statements(guard.lastChild)
  const call = action?.firstChild
  if (other || call?.name !== 'CallExpression' || text(call.firstChild) !== name+'.append' ||
      children(call.lastChild).length !== 3) return
  return 'Collects '+text(call.lastChild.firstChild.nextSibling)+' for each '+text(parts[1])+
    ' in '+text(parts[3])+' where '+text(guard.firstChild.nextSibling)+' is true.'
}

function argumentsFor(fn, actual, text) {
  const params = children(fn.getChild('ParamList')).filter(p=>p.name!=='Comment')
  if (params.some((p,i)=>p.name==='**'||p.name==='*'&&params[i+1]?.name!==',')) return []
  const star=params.find(p=>p.name==='*')
  // Lezer leaves the positional-only slash in the gap between delimiters.
  const slash=params.find((p,i)=>i>0 && p.name===',' &&
    text({from:params[i-1].to,to:p.from}).trim()==='/')
  const rows = []
  let index = 0
  for (const p of params.filter(p => p.name === 'VariableName' && p.prevSibling?.name!=='AssignOp')) {
    const key = text(p)
    const after = p.nextSibling?.name === 'TypeDef' ? p.nextSibling.nextSibling : p.nextSibling
    const fallback = after?.name === 'AssignOp' ? text(after.nextSibling) : ''
    const named=slash && p.from<slash.from ? undefined : actual?.named.get(key)
    const value = star && p.from>star.from ? named : actual?.pos[index++] ?? named
    const annotation = p.nextSibling?.name === 'TypeDef' ? text(p.nextSibling) : ''
    rows.push(key + annotation + (value ? ' ← '+value : fallback ? ' (default '+fallback+')' : ''))
  }
  return rows
}
function getArgs(call, text) {
  const pos = [], named = new Map()
  const args = children(call.lastChild).slice(1,-1)
  for (let i=0; i<args.length; i++) {
    if (args[i].name === ',') continue
    if (['*','**','for'].includes(args[i].name)) return {unknown:true}
    if (args[i+1]?.name === 'AssignOp') {
      if(!args[i+2] || named.has(text(args[i]))) return {unknown:true}
      named.set(text(args[i]), text(args[i+2]))
      i += 2
    } else pos.push(text(args[i]))
  }
  return {pos,named}
}

function analyze(source, start, end=start, incoming, known, parsed) {
  if (source.length > LIMIT) throw Error('Choose a file under 256K characters.')
  const tree = parsed ?? parsePython(source)
  const text = n => n ? clip(source.slice(n.from,n.to).replace(/\s+/g,' ')) : ''
  if (start !== end) {
    const space=source.slice(start,end).search(/\S/)
    if(space>=0) start+=space
  }
  // Snap a caret in leading whitespace to the first token on its own line.
  if(start===end && /[ \t]/.test(source[start])){
    const shift=source.slice(start).match(/^[ \t]+(?=\S)/)?.[0].length||0
    start+=shift
    end=start
  }
  const focus = tree.resolveInner(start, 1)
  let base = ancestor(focus,'Body','Script') || tree.topNode
  while(base.parent && end>base.to) base=ancestor(base.parent,'Body','Script') || tree.topNode
  let selected = start===end ? [] : statements(base).filter(n => n.from < end && n.to > start)
  if (start === end || !selected.length) {
    let current = focus
    while (current && !/Statement$|Definition$/.test(current.name)) current = current.parent
    selected = current ? [current] : []
  }
  const result = {title:'Selection', summary:'', steps:[], inputs:[], notes:[]}
  if (!selected.length) {
    result.summary = 'Place the cursor on a Python name or select a statement.'
    return result
  }
  const push = (node, label) => {
    if (result.steps.length < 32) result.steps.push({from:node.from, label:clip(label)})
    else if (!result.truncated) {
      result.truncated = true
    }
  }
  function describe(n) {
    if(n?.name==='BinaryExpression' && children(n).length===3){
      const [left,op,right]=children(n)
      const meaning=new Map([['*','multiplied by'],['/','divided by'],['+','plus'],['-','minus'],
        ['>=','is at least'],['<=','is at most'],['>','is greater than'],['<','is less than'],
        ['==','equals'],['!=','differs from']]).get(text(op))
      if(meaning) return text(left)+' '+meaning+' '+text(right)
    }
    if(n?.name==='ArrayComprehensionExpression'){
      const parts=children(n)
      if(parts[2]?.name==='for' && parts[4]?.name==='in' && (parts.length===7||parts.length===9 && parts[6].name==='if'))
        return (text(parts[1])===text(parts[3]) ? 'the items from '+text(parts[5])+' as a list' :
          'a list of '+text(parts[1])+' for each '+text(parts[3])+' in '+text(parts[5]))+
          (parts.length===9?' where '+text(parts[7])+' is true':'')
    }
    if(n?.name==='CallExpression'){
      const callee=text(n.firstChild)
      if(callee.endsWith('.splitlines') && text(n.lastChild)==='()')
        return 'the lines from '+callee.slice(0,-11)+' (assuming standard splitlines behavior)'
      return 'the result of '+text(n)
    }
    return text(n)
  }
  function returned(node) {
    const parts=children(node).slice(1)
    return !parts.length ? 'None' : parts.length===1 ? describe(parts[0]) : text(node).slice(6).trim()
  }
  function walk(n, depth=0) {
    if (depth > 10 || result.truncated) return
    const a = n.firstChild, b = n.lastChild
    const prefix = '  '.repeat(depth)
    const add = s => push(n,prefix+s)
    switch(n.name) {
      case 'AssignStatement':
        if (children(n).length === 3 && b.name === 'ArrayExpression' && text(b)==='[]')
          return add('Start '+text(a)+' as an empty list.')
        if (b.name === 'ArrayComprehensionExpression') {
          const p = children(b)
          if (p.length===9 && p[6].name==='if')
            return add('Collect '+text(p[1])+' in '+text(a)+' for each '+text(p[3])+' in '+text(p[5])+' where '+text(p[7])+' is true.')
        }
        if (children(n).length===3 && a.name==='VariableName' && a.nextSibling.name==='AssignOp')
          return add('Store '+describe(b)+' in '+text(a)+'.')
        return add('Assignment · '+text(n))
      case 'ReturnStatement':
        return add('Return '+returned(n))
      case 'YieldStatement': return add('Yield '+(text(n).slice(5).trim()||'None'))
      case 'RaiseStatement': return add(a.nextSibling ? 'Raise '+text(a.nextSibling) : 'Re-raise the current error.')
      case 'UpdateStatement': return add('Update '+text(n))
      case 'ImportStatement': return add('Bring in names with '+text(n))
      case 'ExpressionStatement':
        if (a.name==='CallExpression') {
          const target = text(a.firstChild)
          if (target.endsWith('.append')) return add('Call append on '+target.slice(0,-7)+' with '+text(a.lastChild))
          return add('Call '+text(a))
        }
        return add(text(n))
      case 'IfStatement': case 'ForStatement': case 'WhileStatement': case 'WithStatement': case 'TryStatement':
        let prev = n.from
        for (const body of n.getChildren('Body')) {
          const head = source.slice(prev,body.from).trim().replace(/\s+/g,' ')
          push(body,prefix+head.replace(/^for /,'For each ').replace(/^if /,'When ').replace(/^elif /,'Otherwise, when ').replace(/^else$/,'Otherwise'))
          for (const s of statements(body)) walk(s,depth+1)
          prev = body.to
        }
        return
      case 'FunctionDefinition': return add('Define '+text(n.getChild('VariableName'))+text(n.getChild('ParamList')))
      default: add(text(n))
    }
  }

  let fn, args=incoming
  const first = selected[0]
  if (selected.length===1 && first.name==='FunctionDefinition') fn=first
  if (selected.length===1 && first.name==='DecoratedStatement') fn=first.getChild('FunctionDefinition')
  if (selected.length===1 && !fn) {
    const call = ancestor(focus,'CallExpression') ||
      (['ExpressionStatement','AssignStatement','ReturnStatement'].includes(first.name) ?
        children(first).find(c=>c.name==='CallExpression') : undefined)
    const isVar = focus.name==='VariableName' && (start===end || end===focus.to) &&
      (!call || focus.from >= call.lastChild.from) && focus.from !== first.from
    const target = isVar ? focus : call?.firstChild
    if (target) {
      const key = text(target)
      result.title = isVar ? key : text(call)
      if (!isVar) {
        const importedModule=target.name==='MemberExpression' && sibling(tree,target,text)
        args = target.name==='MemberExpression' && !importedModule ? {unknown:true} : getArgs(call,text)
      }
      if(known && args && !args.unknown){
        const substitute=value=>known.has(value)?String(known.get(value)):value
        args.pos=args.pos.map(substitute)
        for(const [name,value] of args.named) args.named.set(name,substitute(value))
      }
      let binding
      if (target.name === 'VariableName') {
        for (let scope=base; scope && !binding; scope=ancestor(scope.parent,'Script','Body')) {
          for (const s of statements(scope)) {
            if (s.from>=first.from) break
            if (s.name==='FunctionDefinition' && text(s.getChild('VariableName'))===key ||
                s.name==='AssignStatement' && text(s.firstChild)===key) binding=s
          }
          if (!binding && scope.parent?.name==='FunctionDefinition') {
            binding=scope.parent.getChild('ParamList').getChildren('VariableName').find(p=>text(p)===key)
          }
        }
      }
      if (binding?.name==='FunctionDefinition' && !isVar) {
        let uncertain=false
        tree.iterate({from:binding.to,to:target.from,enter(n){
          if(n.name!=='VariableName'||n.from>=target.from||text(n)!==key) return
          const p=n.node.parent
          if(p?.name==='CallExpression' && p.firstChild.from===n.from) return
          uncertain=true
        }})
        if(uncertain) result.notes.push('Another use of '+key+' makes its binding uncertain. Check the definition.')
        else fn=binding
      }
      else if (binding) {
        push(binding, binding.name==='VariableName' ? key+' is a function parameter.' : 'Earlier assignment · '+text(binding))
        result.summary=binding.name==='VariableName' ? key+' is a function parameter. Its value comes from the caller.' :
          binding.name==='FunctionDefinition' ? key+' refers to a function defined in this file.' :
          'An earlier assignment sets '+key+' to '+describe(binding.lastChild)+'. Its current value may differ.'
      } else if (!isVar && !incoming && ['VariableName','MemberExpression'].includes(target.name)) {
        const guide=reference(tree,target,text,target.from)
        if(guide) {
          result.summary=guide.description
          result.notes.push('Standard library · '+guide.origin+' · Assumes the imported function has not been replaced.')
        } else result.lookup={offset:target.lastChild?.from ?? target.from,args,sibling:sibling(tree,target,text)}
        if(!guide) result.notes.push('The implementation is unresolved. Only the call site is shown.')
      }
    }
  }
  if (fn) {
    const body=fn.getChild('Body')
    if(!body || !fn.getChild('ParamList') || !fn.getChild('VariableName')){
      result.summary='Complete the function header and body to see its steps.'
      return result
    }
    result.name=text(fn.getChild('VariableName'))
    result.title=result.name+text(fn.getChild('ParamList'))
    result.definition=fn.from
    if (args?.unknown) result.notes.push('Argument mapping is uncertain. Showing the declaration.')
    result.inputs=argumentsFor(fn,args?.unknown ? undefined : args,text)
    const declared=fn.getChild('TypeDef')
    if (declared) result.notes.push('Declared return type · '+text(declared))
    if (fn.parent?.name==='DecoratedStatement') result.notes.push('A decorator may change this behavior.')
    const steps=statements(body)
    for (const s of steps) {
      if(result.truncated) break
      if(s===steps[0] && s.name==='ExpressionStatement' && s.firstChild?.name==='String') continue
      walk(s)
    }
    result.summary=filtered(body,text)
  } else {
    for(const s of selected) { if(result.truncated) break; walk(s) }
    result.summary ||= result.steps.length===1 ? result.steps[0].label : 'Read these statements in source order.'
    if(result.steps.length===1 && result.summary===result.steps[0].label) result.steps[0].label=text(first)
  }
  const facts=summarize(tree,source,fn,selected,{text,returned,describe,statements})
  Object.assign(result,facts)
  if(fn) result.summary ||= facts.brief
  else if(facts.brief) result.summary=facts.brief
  if(!fn && selected.length>1) result.title=selected.length+' statements'
  Object.assign(result,inspectRange(tree,fn,first,selected.at(-1),text))
  if(result.lookup) result.calls=[]
  let broken=false
  tree.iterate({from:fn?.from ?? first.from,to:fn?.to ?? selected.at(-1).to,enter(n){
    if(!n.type.isError) return
    // A bare yield is valid Python. Lezer inserts a missing expression here.
    const parent=n.node.parent
    if(n.from===n.to && parent?.name==='YieldStatement' && text(parent)==='yield') return
    broken=true
  }})
  if(broken){
    result.notes.push('Incomplete syntax. Check the source before relying on these steps.')
    result.summary='Part of this selection could not be parsed. The source steps may be incomplete.'
  }
  if(fn && !broken) {
    result.flowArgs=args
    result.preview=preview(fn,source,args,result.calls)
    if(fn.firstChild?.name==='async' && !result.summary.includes('async generator')) result.summary='Async function. '+result.summary
    if(result.preview?.reason) result.reason=result.preview.reason
  }
  return result
}
module.exports={analyze,LIMIT}
