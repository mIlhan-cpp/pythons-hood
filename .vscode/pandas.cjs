// Isolated Extension Development Host test. Point PANDAS_ROOT at the pandas 2.2.2 package.
const assert=require('node:assert/strict')
const v=require('vscode')
const path=require('node:path')
const delay=ms=>new Promise(done=>setTimeout(done,ms))
exports.run=async()=>{
  const extension=v.extensions.getExtension('pyhood-local.pythons-hood')
  const root=process.env.PANDAS_ROOT
  const doc=await v.workspace.openTextDocument(v.Uri.file(path.join(root,'core/series.py')))
  const editor=await v.window.showTextDocument(doc)
  const positions=['groupby','unique','sort_values','isna','dropna','sum'].map(name=>{
    const start=doc.getText().lastIndexOf('def '+name+'(')
    assert.ok(start>0)
    return doc.positionAt(start+5)
  })
  const memory=()=>{
    const {rss,heapUsed}=process.memoryUsage()
    return [rss,heapUsed].map(n=>+(n/1048576).toFixed(2))
  }
  const explain=async i=>{
    const at=positions[i%positions.length]
    editor.selection=new v.Selection(at,at)
    const start=performance.now()
    await v.commands.executeCommand('pyhood.explain')
    return performance.now()-start
  }
  await delay(700)
  const before=memory()
  for(let i=0;i<6;i++) await explain(i)
  await delay(700)
  const warm=memory(),times=[],sample=[]
  for(let i=0;i<60;i++){
    times.push(await explain(i))
    sample.push(memory())
    await delay(35)
  }
  await delay(1200)
  const end=memory()
  times.sort((a,b)=>a-b)
  const report={version:extension.packageJSON.version,before,warm,end,peak:[0,1].map(i=>Math.max(...sample.map(s=>s[i]))),median:times[29],p95:times[56]}
  console.log('PANDAS_RESULT '+JSON.stringify(report))
  assert.ok(v.window.tabGroups.all.some(g=>g.tabs.some(t=>t.label==='Python’s Hood')))
}
