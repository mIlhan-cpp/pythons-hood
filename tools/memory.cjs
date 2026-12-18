// Isolate the JS analyzer from the VS Code host. Sample live heap after GC.
const path=require('node:path')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const extension=path.resolve(process.argv[3]||'.')
const {parseCache,analyzeDocument}=require(path.join(extension,'src/document'))
const {render}=require(path.join(extension,'src/view'))
const files=['core/series.py','core/algorithms.py','io/parsers/readers.py']
const docs=files.map(file=>{
  const source=fs.readFileSync(path.join(process.argv[2],file),'utf8')
  const start=source.lastIndexOf('def '+['sort_values','factorize','read_csv'][files.indexOf(file)]+'(')
  assert.ok(start>=0)
  const end=source.length
  return {file,start,version:1,offsetAt:x=>x,lineAt:()=>({range:{end}}),getText:()=>source}
})
const cache=parseCache(1)
function measure(){
  global.gc()
  return +(process.memoryUsage().heapUsed/1048576).toFixed(2)
}
function explain(doc){
  const r=analyzeDocument(doc,doc.start,doc.start,undefined,cache)
  assert.ok(r.name)
  render(r,doc.file,x=>x,true)
}
for(let i=0;i<30;i++) explain(docs[i%docs.length])
const warm=measure()
for(let i=0;i<1000;i++) explain(docs[0])
const same=measure()
for(let i=0;i<300;i++) explain(docs[i%docs.length])
const switchFiles=measure()
cache.clear()
console.log({warm,same,switchFiles,cleared:measure()})
