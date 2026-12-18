const test=require('node:test')
const assert=require('node:assert/strict')
const {analyze}=require('../src/analyze')
const {render}=require('../src/view')
const src=require('node:fs').readFileSync('examples/demo.py','utf8')
function call(s,token){return analyze(s,s.lastIndexOf(token))}
test('models safe integer arithmetic and default arguments',()=>{
  assert.deepEqual(call(src,'ticket_price').preview,{predicted:'34',trace:[['subtotal','36']]})
  assert.equal(call('def f(a,b): return (a-b)*2\nf(b=2,a=6)','f(').preview.predicted,'8')
})
test('ordered branches include exact threshold and neighbors',()=>{
  const r=call(src,'age_group')
  assert.equal(r.preview.predicted,'"adult"')
  assert.deepEqual(r.preview.examples.map(e=>e[1]),['"child"','"teen"','"teen"','"teen"','"adult"','"adult"'])
  const page=render(r,'demo.py',x=>x,false)
  assert.match(page,/age_group\(17\)/)
  assert.match(page,/Predicted result/)
})
test('unknown input keeps the examples without an actual call prediction',()=>{
  const r=call(src+'\nage_group(years)','age_group')
  assert.equal(r.preview.predicted,undefined)
  assert.equal(r.preview.examples.length,6)
})
test('unsupported arithmetic, effects, decorations and unknown calls stay unpredicted',()=>{
  for(const def of ['def f(x): return x/3','def f(x): return x * 9007199254740991',
    'def f(x): return other(x)','def f(x):\n    log(x)\n    return 2',
    '@wrapper\ndef f(x): return x','async def f(x): return x','def f(*xs): return 3',
    'def f(x): return 3\nif debug: f = other']){
    assert.equal(call(def+'\nf(3)','f(').preview,undefined,def)
  }
})
test('conditional examples escape source text',()=>{
  const r=call('def f(x):\n    if x < 1: return "<img>"\n    return None\nf(0)','f(')
  assert.equal(r.preview.predicted,'"<img>"')
  assert.doesNotMatch(render(r,'f.py',x=>x,false),/<img>/)
})
test('library references follow module and function aliases',()=>{
  for(const s of ['import json as j\nj.loads(raw)','from json import loads as parse\nparse(raw)']){
    assert.match(analyze(s,s.indexOf('\n')+1).summary,/Decodes JSON/)
  }
})
test('suppress library claims for replacement parameters and assignments',()=>{
  for(const s of ['import json\ndef f(json): return json.loads(raw)','import json\njson=other\njson.loads(raw)']){
    assert.doesNotMatch(call(s,'json.loads').summary,/Decodes JSON/)
  }
})
