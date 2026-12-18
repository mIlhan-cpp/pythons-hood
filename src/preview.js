// Model a small, closed subset of Python. Never invoke project functions.
const integer = s => /^-?(?:0|[1-9][0-9]*)$/.test(s) && Number.isSafeInteger(Number(s))
const compare = new Map([
  ['<',(a,b)=>a<b], ['<=',(a,b)=>a<=b], ['>',(a,b)=>a>b], ['>=',(a,b)=>a>=b],
  ['==',(a,b)=>a===b], ['!=',(a,b)=>a!==b]
])
const arithmetic = new Map([['+',(a,b)=>a+b],['-',(a,b)=>a-b],['*',(a,b)=>a*b]])
function parts(node) {
  const items=[]
  for(let n=node?.firstChild;n;n=n.nextSibling) {
    if(n.name!=='Comment' && n.name!==':') items.push(n)
  }
  return items
}

function preview(fn, source, args, calls=[], returns=new Map()) {
  if(fn.parent?.name==='DecoratedStatement'||fn.firstChild?.name!=='def'||fn.to-fn.from>4000) return
  const raw=n=>source.slice(n.from,n.to)
  const name=raw(fn.getChild('VariableName'))
  const params=parts(fn.getChild('ParamList')).slice(1,-1)
  if(params.some(p=>!['VariableName',',','TypeDef','AssignOp','Number','UnaryExpression'].includes(p.name))) return
  const names=[], defaults=new Map()
  for(let i=0;i<params.length;i++){
    if(params[i].name!=='VariableName') return
    const key=raw(params[i])
    if(names.includes(key)) return
    names.push(key)
    if(params[i+1]?.name==='TypeDef') i++
    if(params[i+1]?.name==='AssignOp'){
      const value=raw(params[i+2])
      if(!integer(value)) return
      defaults.set(key,Number(value))
      i+=2
    }
    if(params[i+1] && params[++i].name!==',') return
  }
  const body=parts(fn.getChild('Body'))
  if(!body.length || body.length>16) return
  let env
  if(args && !args.unknown && args.pos.length<=names.length){
    const given=new Map(args.pos.map((v,i)=>[names[i],v]))
    for(const [key,val] of args.named){
      if(!names.includes(key)||given.has(key)) return
      given.set(key,val)
    }
    if(names.every(k=>given.has(k)?integer(given.get(k)):defaults.has(k))){
      env=new Map(defaults)
      for(const [key,val] of given) env.set(key,Number(val))
    }
  }

  // Only accept direct, ordered comparisons with one literal return per arm.
  if(body[0].name==='IfStatement' && names.length===1){
    const rules=[], boundaries=new Set()
    function add(test, ret) {
      if(ret?.name!=='ReturnStatement'||parts(ret).length!==2) return false
      const value=raw(ret.lastChild)
      if(!integer(value)&&! /^(?:True|False|None|"[^"\\\n]*"|'[^'\\\n]*')$/.test(value)) return false
      if(!test) { rules.push({value});return true }
      const [left,op,right,extra]=parts(test)
      if(test.name!=='BinaryExpression'||extra||!right||raw(left)!==names[0]||
        !compare.has(raw(op))||!integer(raw(right))) return false
      const limit=Number(raw(right))
      boundaries.add(limit)
      rules.push({value,condition:raw(test),matches:x=>compare.get(raw(op))(x,limit)})
      return true
    }
    for(const statement of body){
      if(rules.length && !rules.at(-1).matches) return
      if(statement.name==='ReturnStatement'){
        if(!add(null,statement)) return
        continue
      }
      if(statement.name!=='IfStatement') return
      const nodes=parts(statement)
      for(let i=0;i<nodes.length;){
        const keyword=nodes[i++].name
        const test=keyword==='else'?null:nodes[i++]
        const block=parts(nodes[i++])
        if(block.length!==1||!add(test,block[0])) return
      }
    }
    if(!rules.length||rules.at(-1).matches||boundaries.size>4) return
    const output=x=>rules.find(r=>!r.matches||r.matches(x)).value
    const values=[...new Set([...boundaries].flatMap(b=>[b-1,b,b+1]))].filter(Number.isSafeInteger).sort((a,b)=>a-b)
    return {
      summary:'Checks '+names[0]+' in order and returns the first matching result.',
      predicted:env?output(env.get(names[0])):undefined,
      reason:env?(rules.find(r=>!r.matches||r.matches(env.get(names[0])))?.condition || 'No earlier condition matches.') : undefined,
      examples:values.map(x=>[name+'('+x+')',output(x)])
    }
  }

  if(!env || body.at(-1).name!=='ReturnStatement') return
  function calc(n,depth=0) {
    if(!n||depth>12) return
    if(integer(raw(n))) return Number(raw(n))
    if(n.name==='VariableName') return env.get(raw(n))
    if(n.name==='CallExpression'){
      const link=calls.find(c=>c.offset===n.from)
      if(!link) return
      const known=new Map(env)
      // An inner call must finish before the outer call can receive its value.
      for(const arg of parts(n.lastChild).slice(1,-1)){
        if(arg.name===',' || arg.name==='AssignOp') continue
        const value=calc(arg,depth+1)
        if(value!==undefined && raw(arg).length<150) known.set(raw(arg),value)
      }
      link.known=known
      const value=returns.get(n.from)
      if(typeof value==='string' && integer(value)) return Number(value)
      return
    }
    const [a,op,b,extra]=parts(n)
    if(n.name==='ParenthesizedExpression') return calc(op,depth+1)
    if(n.name!=='BinaryExpression'||extra||!b) return
    const apply=arithmetic.get(raw(op))
    if(!apply) return
    const left=calc(a,depth+1),right=calc(b,depth+1)
    if(!Number.isSafeInteger(left)||!Number.isSafeInteger(right)) return
    const value=apply(left,right)
    if(Number.isSafeInteger(value)) return value
  }
  const trace=[]
  for(const [i,s] of body.entries()){
    const p=parts(s)
    const final=i===body.length-1
    if(final ? p.length!==2 : s.name!=='AssignStatement'||p.length!==3||
        p[0].name!=='VariableName'||p[1].name!=='AssignOp') return
    const value=calc(p.at(-1))
    if(value===undefined) return
    if(final) return {predicted:String(value),trace}
    env.set(raw(p[0]),value)
    trace.push([raw(p[0]),String(value)])
  }
}
module.exports={preview}
