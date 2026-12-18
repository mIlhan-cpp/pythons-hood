// node tools/audit.cjs /path/to/package [extension-root] > audit.json
const fs=require('node:fs')
const path=require('node:path')
const root=process.argv[2],extension=path.resolve(process.argv[3]||'.')
const {analyzeDocument,parseCache}=require(path.join(extension,'src/document'))
const {render}=require(path.join(extension,'src/view'))
const {files,lines}=JSON.parse(require('node:child_process').execFileSync(process.env.TEST_PYTHON||'python3.12',
  ['-I','-B','-S',path.join(__dirname,'definitions.py'),root],{maxBuffer:16*1024**2}))

function buffer(source){
  const lines=source.split('\n')
  const starts=[0]
  for(const line of lines) starts.push(starts.at(-1)+line.length+1)
  return {lineCount:lines.length,version:1,offsetAt:p=>p,positionAt:pos=>{
    let lo=0,hi=lines.length
    while(hi-lo>1){
      const m=(lo+hi)>>1
      if(starts[m]<=pos) lo=m
      else hi=m
    }
    return {line:lo,character:pos-starts[lo]}
  },lineAt:i=>{
    const text=lines[i],start=starts[i]
    return {lineNumber:i,text,isEmptyOrWhitespace:!text.trim(),firstNonWhitespaceCharacterIndex:text.search(/\S/),
      range:{start,end:start+text.length,with:({end})=>({start,end})}}
  },getText:r=>r?source.slice(r.start,r.end):source}
}
const records=[],stats={files:Object.keys(files).length,lines,definitions:0,wrongName:0,parserWarnings:0,exceptions:0,partialBody:0,documented:0,visibleDocs:0}
for(const [file,defs] of Object.entries(files)){
  if(!defs.length) continue
  const doc=buffer(fs.readFileSync(path.join(root,file),'utf8').replaceAll('\r\n','\n'))
  const cache=parseCache()
  for(const [line,name,docline] of defs){
    const row=doc.lineAt(line-1)
    const start=row.range.start+row.text.indexOf(name,row.text.indexOf('def ')+4)
    stats.definitions++
    try{
      const r=analyzeDocument(doc,start,start,undefined,cache)
      const html=render(r,path.basename(file),p=>doc.positionAt(p).line+1,true).split('<summary>More information')[0]
      const visible=html.includes('From the docstring')
      if(docline){stats.documented++; if(visible) stats.visibleDocs++}
      if(r.name!==name) stats.wrongName++
      const warning=r.notes.some(s=>/^Incomplete (syntax|excerpt)/.test(s))
      if(warning) stats.parserWarnings++
      if(r.summary.startsWith('Partial function')) stats.partialBody++
      records.push({file,line,name,docline,visible,warning,decorator:r.decoratorSummary,summary:r.summary,steps:r.steps.length,actual:r.name,risks:r.risks?.map(x=>x.label)})
    }catch(e){stats.exceptions++;records.push({file,line,name,error:e.message})}
  }
}
console.log(JSON.stringify({stats,records}))
