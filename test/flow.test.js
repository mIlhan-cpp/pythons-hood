const test=require('node:test')
const assert=require('node:assert/strict')
const {analyze}=require('../src/analyze')
const {buildFlow}=require('../src/flow')
const {render}=require('../src/view')

async function flow(source){
  const file={fileName:'sample.py',uri:'file:///sample.py',version:1,getText:()=>source,
    positionAt:i=>({line:source.slice(0,i).split('\n').length-1})}
  const result=analyze(source,source.lastIndexOf('\n')+1)
  return buildFlow(file,result,async(doc,start,end,known)=>({doc,result:analyze(source,start,end,undefined,known)}))
}
test('separate invocations with dependent inputs have separate results',async()=>{
  const {root}=await flow('def twice(n): return n * 2\ndef calc(x):\n    a=twice(x)\n    b=twice(a)\n    return b+1\ncalc(3)')
  assert.deepEqual(root.children.map(n=>n.value),['6','12'])
  assert.equal(root.value,'13')
})
test('nested arguments flow into the outer call',async()=>{
  const {root}=await flow('def inc(x): return x+1\ndef twice(n): return n*2\ndef main(x): return twice(inc(x))\nmain(5)')
  assert.deepEqual(root.children.map(n=>n.value),['6','12'])
  assert.equal(root.value,'12')
})
test('cycles stop and unknown values are not fabricated',async()=>{
  const {root}=await flow('def loop(n): return loop(n)\nloop(2)')
  assert.equal(root.value,undefined)
  assert.equal(root.children[0].reason,'Recursive call')
})
test('missing calls and unsafe display text remain data',async()=>{
  const flowResult=await flow('def f(x): return missing("<img>")\nf(1)')
  const html=render({title:'f',summary:'',inputs:[],steps:[],notes:[],calls:[{label:'missing()',offset:0}],flow:flowResult},'x',()=>1,true)
  assert.match(html,/No unique Python definition/)
  assert.doesNotMatch(html,/<img>/)
  flowResult.sources[0].file.version++
  assert.throws(flowResult.validate,/Source changed/)
})
test('large functions have an explicit partial marker',async()=>{
  const r=await flow('def twice(n): return n * 2\ndef main(x):\n'+'    x=twice(x)\n'.repeat(10)+'    return x\nmain(1)')
  assert.equal(r.root.children.length,8)
  assert.equal(r.limited,true)
  assert.equal(r.root.value,undefined)
})
