// Run against a packaged extension in an isolated VS Code Extension Development Host.
const v=require('vscode')
const assert=require('node:assert/strict')
const path=require('node:path')
exports.run=async()=>{
  const ext=v.extensions.getExtension('pyhood-local.pythons-hood')
  assert.ok(ext)
  const {analyzeDocument}=require(path.join(ext.extensionPath,'src','document.js'))
  if(process.env.PANDAS_ROOT){
    const file=path.join(process.env.PANDAS_ROOT,'core','frame.py')
    const frame=await v.workspace.openTextDocument(v.Uri.file(file))
    const view=await v.window.showTextDocument(frame)
    const name=frame.getText().lastIndexOf('def dropna(')
    assert.ok(name>0)
    const at=frame.positionAt(name+4)
    view.selection=new v.Selection(at,at)
    const result=analyzeDocument(frame,name+4,name+4)
    assert.equal(result.partial,true)
    assert.equal(result.name,'dropna')
    assert.match(result.summary,/not inplace.*_update_inplace.*returns None/)
    const last=frame.positionAt(result.highlights.at(-1).from)
    assert.equal(frame.lineAt(last.line).text.trim(),'return None')
    await v.commands.executeCommand('pyhood.explain')
    console.log('Verified DataFrame.dropna in VS Code, including its final return line')
  }
  const content='# data\n'.repeat(99996)+'def transform(x):\n    value = x * 2\n    return value\n'
  const doc=await v.workspace.openTextDocument({language:'python',content})
  const editor=await v.window.showTextDocument(doc)
  editor.selection=new v.Selection(99996,5,99996,5)
  const start=doc.offsetAt(editor.selection.start)
  const r=analyzeDocument(doc,start,start)
  assert.equal(doc.lineCount,100000)
  assert.equal(r.partial,true)
  assert.match(r.summary,/x multiplied by 2/)
  assert.equal(doc.positionAt(r.steps.at(-1).from).line,99998)
  await v.commands.executeCommand('pyhood.explain')
  for(let i=0;i<50;i++){
    if(v.window.tabGroups.all.some(g=>g.tabs.some(t=>t.label==='Python’s Hood'))){
      console.log('Python’s Hood smoke passed on 100,000 lines')
      return
    }
    await new Promise(r=>setTimeout(r,100))
  }
  assert.fail('Explanation panel did not open')
}
