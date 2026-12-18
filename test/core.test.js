const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {analyze,LIMIT}=require('../src/analyze')
const {render}=require('../src/view')
const {explainAI}=require('../src/ai')
const demo=fs.readFileSync('examples/demo.py','utf8')
test('recognizes a guarded append and call arguments',()=>{
  const r=analyze(demo,demo.lastIndexOf('eligible_ids'))
  assert.match(r.summary,/Collects user.id/)
  assert.deepEqual(r.inputs,['users ← records','minimum ← 21'])
  assert.equal(r.steps.length,5)
})
test('follows a provider target with a typed parameter',()=>{
  const call=analyze(demo,demo.lastIndexOf('load'))
  const src=fs.readFileSync('examples/helpers.py','utf8')
  const at=src.indexOf('read_names')
  assert.deepEqual(analyze(src,at,at,call.lookup.args).inputs,['path: Path ← path'])
})
test('parameter shadows a global helper',()=>{
  const src='def f(x): return 5\ndef g(f): return f(1)'
  assert.match(analyze(src,src.lastIndexOf('f(')).steps[0].label,/parameter/)
})
test('does not infer collection after additional mutations',()=>{
  const src=demo.replace('return result','result.clear()\n    return result')
  assert.doesNotMatch(analyze(src,src.indexOf('eligible_ids')).summary,/Collects/)
})
test('finds assignments despite UTF-16 and CRLF',()=>{
  const src='a = "🐍"\r\nx = a\r\nprint(x)'
  assert.equal(analyze(src,src.lastIndexOf('x')).steps[0].from,src.indexOf('x'))
})
test('preserves alternate paths',()=>{
  const r=analyze('def f(x):\n    if x < 0: return 0\n    else: return x * 2',0)
  assert.deepEqual(r.steps.map(i=>i.label.trim()),['When x < 0','Return 0','Otherwise','Return x multiplied by 2'])
})
test('multi-line range excludes next line',()=>{
  assert.equal(analyze('a=1\nb=2\nc=3',0,8).steps.length,2)
})
test('size and output are bounded',()=>{
  assert.throws(()=>analyze('x'.repeat(LIMIT+1),0))
  const s='x=1\n'.repeat(80)
  assert.equal(analyze(s,0,s.length).steps.length,32)
})
test('page escapes code and model output',()=>{
  const html=render({title:'<img>',summary:'</script><script>evil()',steps:[],inputs:[],notes:[]},'x',()=>1,false)
  assert.doesNotMatch(html,/<img>|<script>evil/)
  assert.match(html,/default-src 'none'/)
})
test('AI sends only the snippet, one short instruction and a capped free request',async()=>{
  const answer=await explainAI('x=2','fake',async(url,options)=>{
    const body=JSON.parse(options.body)
    assert.equal(url,'https://openrouter.ai/api/v1/chat/completions')
    assert.equal(body.model,'openrouter/free')
    assert.equal(body.max_tokens,160)
    assert.equal(body.messages[1].content,'x=2')
    assert.equal(body.messages.length,2)
    assert.equal(options.redirect,'error')
    return {ok:true,json:async()=>({choices:[{message:{content:'Sets x.'}}]})}
  })
  assert.equal(answer,'Sets x.')
})
test('rejects oversized AI input and handles free limits',async()=>{
  await assert.rejects(explainAI('x'.repeat(1201),'fake'),/1,200/)
  await assert.rejects(explainAI('x','fake',async()=>({status:429})),/limit/)
})
test('shortcut and toolbar both invoke the Python-only offline command',()=>{
  const {commands,keybindings,menus}=require('../package.json').contributes
  const cmd=commands.find(c=>c.command==='pyhood.explain')
  assert.equal(cmd.icon,'$(book)')
  assert.deepEqual(keybindings.find(k=>k.command===cmd.command),{
    command:cmd.command,key:'ctrl+alt+e',mac:'cmd+alt+e',when:'editorTextFocus && editorLangId == python'
  })
  assert.equal(menus['editor/title'].find(m=>m.command===cmd.command).when,'resourceLangId == python')
})
