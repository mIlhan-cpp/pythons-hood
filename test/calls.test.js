const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {analyze}=require('../src/analyze')
const {definitionAt}=require('../src/calls')
const {disassemble}=require('../src/bytecode')
const {render}=require('../src/view')
const demo=file=>fs.readFileSync(path.join(__dirname,'../examples',file),'utf8')

test('three files, aliased function, inferred values and final prediction',()=>{
  let source=demo('checkout.py')
  let r=analyze(source,source.indexOf('checkout(3)'))
  assert.deepEqual(r.inputs,['count ← 3'])
  for(const [file,name,value] of [['pricing.py','quote','count ← 3'],['discounts.py','apply_discount','subtotal ← 36']]){
    const call=r.calls[0]
    const {lookup}=analyze(source,call.offset,call.offset,undefined,call.known)
    assert.deepEqual(lookup.sibling,{file,name})
    source=demo(file)
    const at=definitionAt(source,name)
    r=analyze(source,at,at,lookup.args)
    assert.deepEqual(r.inputs,[value])
  }
  assert.equal(r.preview.predicted,'34')
})
test('ignore ambiguous definitions, nested bodies and hidden imports',()=>{
  assert.equal(definitionAt('def f(): pass\ndef f(): pass','f'),undefined)
  const src='from m import f\ndef wrapper(f):\n    def unused(): return hidden()\n    return f(1)'
  assert.deepEqual(analyze(src,src.indexOf('wrapper')).calls.map(c=>c.label),['f(1)'])
  assert.equal(analyze(src,src.lastIndexOf('f(1)')).lookup,undefined)
})
test('restricted mode hides compiler control, escapes names and shows Back',()=>{
  const r=analyze('def f(): return work("<tag>")',0)
  const page=render(r,'x.py',()=>1,false,['<parent>'])
  assert.match(page,/Back to &lt;parent&gt;/)
  assert.doesNotMatch(page,/id="bytecode"|<tag>/)
})
test('compile only, no imports or execution, select one nested scope and line',async()=>{
  const source='if True == True: raise RuntimeError("do not run")\nimport no_such_module\ndef f(a):\n    def inner(x):\n        return x - 2\n    return inner(a)'
  const data=await disassemble({source,name:'inner',line:4,start:5,end:5},process.env.TEST_PYTHON)
  assert.equal(data.scope,'inner')
  assert.ok(data.rows.length>0 && data.rows.every(r=>r.line===5))
  assert.ok(data.rows.some(r=>r.op.startsWith('RETURN')))
  assert.ok(data.rows.some(r=>r.op.startsWith('BINARY')))
})
test('invalid syntax returns a readable error',async()=>{
  await assert.rejects(disassemble({source:'def (:'},process.env.TEST_PYTHON),/Cannot compile line 1/)
})
test('bytecode length is capped and markup is escaped',async()=>{
  const source='print("<img>")\n'.repeat(50)
  const data=await disassemble({source,name:'',line:1,start:1,end:50},process.env.TEST_PYTHON)
  assert.equal(data.rows.length,80)
  const html=render({...analyze(source,0),bytecode:data},'x.py',()=>1,true)
  assert.match(html,/Source line 1/)
  assert.doesNotMatch(html,/<img>/)
})
