const test=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {analyze}=require('../src/analyze')
const {render}=require('../src/view')
const {analyzeDocument,parseCache}=require('../src/document')

const sample=readFileSync('examples/report.py','utf8')
const htmlFor=result=>render(result,'sample.py',x=>x+1,true)
test('the primary answer shows linked warnings and output before the closed walkthrough',()=>{
  const r=analyze(sample,sample.lastIndexOf('build_report'))
  assert.match(r.summary,/active_customers.*order_total.*returns total/)
  const html=htmlFor(r)
  const [front,more]=html.split('<summary>More information</summary>')
  assert.match(front,/May raise ValueError when not rows/)
  assert.match(front,/May write text/)
  assert.match(front,/Show call flow/)
  assert.match(front,/<details class="details"\s*>$/)
  assert.doesNotMatch(front,/Source steps|Show bytecode|for AI…/)
  assert.match(more,/Show bytecode/)
  assert.match(more,/Follow a call/)
  assert.match(more,/From the docstring/)
})
test('common loops, early exits and side effects have concise explanations',()=>{
  assert.match(analyze(sample,sample.indexOf('def order')).summary,/Adds .*amount.*returns the total/)
  assert.match(analyze(sample,sample.indexOf('def active')).summary,/items from rows/)
  const first=analyze('def f(items):\n    for i in items:\n        if i.ready: return i\n    return None',0)
  assert.match(first.summary,/first i in items.*None/)
  assert.match(analyze('if ready:\n    publish(data)',0).summary,/If ready.*calls publish/)
  const r=analyze('def f(rows):\n    rows.append(1)\n    return rows',0)
  assert.match(r.risks[0].label,/May change rows/)
  assert.doesNotMatch(analyze('def f(x):\n    def g():\n        raise Hidden()\n    return x',0).summary,/Hidden/)
})
test('a late return and an explicit raise remain visible in a long function',()=>{
  const src='def f(items):\n'+'    x = 1\n'.repeat(4000)+'    if not items:\n        raise ValueError()\n    return finish(items)'
  const r=analyze(src,0)
  assert.ok(r.truncated)
  assert.equal(r.steps.length,32)
  assert.ok(r.highlights.length<=3)
  const front=htmlFor(r).split('<summary>More information')[0]
  assert.match(front,/finish\(items\)/)
  assert.match(front,/ValueError/)
  assert.doesNotMatch(front,/Store 1 in x/)
})
test('predictions include the matching condition without exposing the whole table',()=>{
  const src='def classify(age):\n    if age < 18: return "minor"\n    return "adult"\nclassify(12)'
  const html=htmlFor(analyze(src,src.lastIndexOf('classify')))
  const front=html.split('<summary>More information')[0]
  assert.match(front,/Matched age &lt; 18/)
  assert.match(front,/Predicted result/)
  assert.doesNotMatch(front,/Example call/)
})
test('large flow uses a fold, with a working command to expand the rest',()=>{
  const root={title:'main()',inputs:[],children:Array.from({length:8},(_,i)=>({title:'call'+i+'()',inputs:[],children:[]}))}
  const page=htmlFor({title:'main',summary:'Test',flow:{root},calls:[{offset:1,label:'call()'}],inputs:[],notes:[],steps:[]})
  assert.match(page,/<details class="subtree">/)
  assert.match(page,/Expand all/)
  assert.match(page,/call7\(\)/)
})
test('the cache only reuses unchanged trees for up to three buffers',()=>{
  const parse=parseCache(),doc={version:1}
  const first=parse(doc,'x=1')
  assert.equal(parse(doc,'x=1'),first)
  doc.version++
  const changed=parse(doc,'x=2')
  assert.notEqual(changed,first)
  for(let i=0;i<3;i++) parse({},'pass')
  assert.notEqual(parse(doc,'x=2'),changed)
})

// Stand-in for a 100,000 line document. Reading it in full fails this test.
test('oversized files read only the chosen range, with absolute jump offsets',()=>{
  const startLine=99995,base=startLine*10
  const lines=['def test(x):','    if not x:','        raise ValueError()','    return x * 2','']
  const starts=[base]
  for(const text of lines) starts.push(starts.at(-1)+text.length+1)
  const src=lines.join('\n')
  const doc={lineCount:100000,offsetAt:p=>p,positionAt:i=>({line:startLine+starts.findLastIndex(n=>n<=i)}),
    lineAt:n=>{
      const i=n-startLine,text=lines[i],start=starts[i]
      return {lineNumber:n,text,isEmptyOrWhitespace:!text,firstNonWhitespaceCharacterIndex:text.search(/\S/),
        range:{start,end:start+text.length,with:({end})=>({start,end})}}
    },
    getText:range=>{
      assert.ok(range)
      return src.slice(range.start-base,range.end-base)
    }}
  const r=analyzeDocument(doc,base+4,base+4)
  assert.equal(r.partial,true)
  assert.equal(r.risks[0].from,base+src.indexOf('raise'))
  assert.equal(r.steps.at(-1).from,base+src.indexOf('return'))
  assert.equal(r.definition,base)
  assert.match(r.summary,/x multiplied by 2/)
  assert.doesNotMatch(htmlFor(r),/Show bytecode|Show call flow/)
  const block=analyzeDocument(doc,starts[3],starts[4])
  assert.equal(block.steps[0].from,starts[3]+4)
})

test('the panel cache holds one unchanged snapshot and can release it',()=>{
  const cache=parseCache(1)
  const doc={version:1}
  const first=cache(doc,'pass')
  assert.equal(cache(doc,'pass'),first)
  cache({},'pass')
  const next=cache(doc,'pass')
  assert.notEqual(next,first)
  cache.clear()
  assert.notEqual(cache(doc,'pass'),next)
})

test('large file with an outdented signature closing line keeps the body and offsets',()=>{
  const lines=['    def clean(', '        self, *,', '        inplace=False,', '    ):',
    '        """Remove empty rows."""', '        if not inplace:', '            return result',
    '        self.update(result)', '        return None', '    def other(self): return wrong']
  const start=300000,src=lines.join('\n')
  let pos=start
  const rows=lines.map((text,i)=>{
    const a=pos
    pos+=text.length+1
    return {lineNumber:i+1,text,range:{start:a,end:pos-1,with:({end})=>({start:a,end})}}
  })
  const doc={lineCount:rows.length+1,lineAt:i=>rows[i-1],offsetAt:p=>p,positionAt:()=>({line:1}),
    getText:r=>src.slice(r.start-start,r.end-start)}
  const r=analyzeDocument(doc,start+8,start+13)
  assert.equal(r.name,'clean')
  assert.equal(r.definition,start+4)
  assert.equal(r.steps.at(-1).from,start+src.indexOf('return None'))
  assert.match(r.summary,/Returns result when not inplace.*calls self.update.*returns None/)
  assert.deepEqual(r.inputs,['self','inplace (default False)'])
  assert.doesNotMatch(htmlFor(r),/wrong|Show bytecode|Show call flow/)
})

test('short wrappers lead with their documented purpose and skip docs in the steps',()=>{
  const r=analyze('def check(obj):\n    """Detect missing values\n    in a sequence."""\n    return _check(obj)',0)
  const front=htmlFor(r).split('<summary>More information')[0]
  assert.match(front,/From the docstring.*Detect missing values in a sequence.*_check\(obj\)/s)
  assert.equal(r.steps.length,1)
  const src='@Appender(doc.format(summary="Read <rows>."))\ndef read(path): return _read(path)'
  assert.match(htmlFor(analyze(src,src.indexOf('def read'))),/From the decorator.*Read &lt;rows&gt;\./s)
  assert.doesNotMatch(htmlFor(analyze(src.replace('"Read <rows>."','make_doc()'),0)),/From the decorator/)
})

test('keyword-only parameters keep their names and caller values appear first',()=>{
  const src='def parse(path, /, *, a=1, b=2, c=3, mode="auto"): return path\nparse(p, mode="csv")'
  const r=analyze(src,src.lastIndexOf('parse'))
  assert.deepEqual(r.inputs,['path ← p','a (default 1)','b (default 2)','c (default 3)','mode ← "csv"'])
  assert.match(htmlFor(r).split('<summary>More information')[0],/mode ← "csv"/)
})

test('a nested exception keeps both guards',()=>{
  const r=analyze('def read(engine, iterator):\n    if engine == "fast":\n        if iterator: raise ValueError()',0)
  assert.equal(r.risks[0].label,'May raise ValueError when (engine == "fast") and (iterator)')
})

test('bare yield and supported with targets do not break the following definition',()=>{
  for(const target of ['(left, right)','(\n        left,\n        right,\n    )','self.handle']){
    const src='def use():\n    with open_pair() as '+target+':\n        yield\n\ndef later(): return 42'
    const r=analyze(src,0)
    assert.match(r.summary,/generator/)
    assert.equal(r.steps.at(-1).from,src.indexOf('yield'))
    assert.equal(analyze(src,src.indexOf('later')).summary,'Returns 42.')
  }
  assert.match(analyze('def f():\n    with open_pair() as (left,,right):\n        pass',0).summary,/could not be parsed/)
})

test('long lists of possible returns stay in More information',()=>{
  const r=analyze('def f(x):\n    if x: return _build_result_with_many_arguments(x, key=key, sort=True)\n    if x is None: return None\n    return _other_result(x)',0)
  const [front,more]=htmlFor(r).split('<summary>More information')
  assert.match(front,/3 return paths.*More information/)
  assert.match(more,/Possible results.*_other_result/s)
})
