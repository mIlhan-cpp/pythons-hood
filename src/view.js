const {randomBytes}=require('node:crypto')
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const short=(s,n=80)=>s.length>n?s.slice(0,n-1)+'…':s
const chips=items=>items.map(s=>'<code>'+esc(s)+'</code>').join(' ')
const rows=items=>items.map(([key,value])=>'<tr><td>'+esc(key)+'</td><td>'+esc(value)+'</td></tr>').join('')

function previewHTML(preview){
  if(!preview) return ''
  let out=''
  if(preview.trace?.length) out+='<h2>Intermediate values</h2><table>'+rows(preview.trace)+'</table>'
  if(preview.examples?.length){
    out+='<details><summary>Try the boundaries · '+preview.examples.length+' examples</summary>'+
      '<table><thead><tr><th>Example call</th><th>Predicted return</th></tr></thead><tbody>'+rows(preview.examples)+'</tbody></table>'+
      '<footer>These examples reflect the conditions as written.</footer></details>'
  }
  return out
}
function bytecodeHTML(data){
  if(!data) return '<button id="bytecode">Show bytecode · compile locally</button>'
  let html='<details open><summary>CPython '+esc(data.version)+' · '+esc(data.scope)+'</summary><p>Compiled instructions in bytecode order. Branches can skip steps.</p>'
  let last
  for(const row of data.rows){
    if(row.line!==last) html+='<h2>Source line '+esc(row.line)+'</h2>'
    last=row.line
    html+='<div class="op"><small>'+esc(row.offset)+'</small><div><code>'+esc(row.op)+' '+esc(row.arg)+'</code>'+
      (row.help?'<div>'+esc(row.help)+'</div>':'')+'</div></div>'
  }
  if(!data.rows.length) html+='<p>No instructions map to these lines. Try the enclosing function.</p>'
  if(data.limited) html+='<aside>Showing up to 80 instructions. Select fewer lines for detail.</aside>'
  return html+'</details>'
}

function flowHTML(flow){
  if(!flow) return '<button class="action" id="flow">Show call flow <span aria-hidden="true">↳</span></button>'
  const size=n=>1+n.children.reduce((count,child)=>count+size(child),0)
  const total=size(flow.root)
  function branch(node,depth=0){
    const link=node.index===undefined?'':'<button class="jump" data-source="'+node.index+'">'+esc(node.file)+' · L'+node.line+'</button>'
    const input=node.inputs.length?node.inputs.map(esc).join(' · '):node.reason?'Inputs unknown':!node.unknownArgs && node.title.endsWith('()')?'No arguments':'Inputs unknown'
    const outcome=node.value!==undefined?'<strong>'+esc(node.value)+'</strong>':'<em>Unknown</em>'
    const note=node.reason || (node.value===undefined && node.expression?'Return expression · '+node.expression:'')
    const alias=node.via && node.via.split('(')[0]!==node.title.split('(')[0]
    let nested=''
    if(node.children.length){
      nested='<ol>'+node.children.map(child=>branch(child,depth+1)).join('')+'</ol>'
      if(total>6 && (depth>0||node.children.length>4)){
        const count=size(node)-1
        nested='<details class="subtree"><summary>'+count+(count===1?' nested call':' nested calls')+'</summary>'+nested+'</details>'
      }
    }
    return '<li><section><div class="pair"><b>'+esc(node.title)+'</b>'+link+'</div>'+
      (alias?'<div class="via">Called as '+esc(node.via)+'</div>':'')+
      '<div class="pair values"><span>'+input+'</span><span>↩ Return '+outcome+'</span></div>'+
      (note?'<div class="via">'+esc(note)+'</div>':'')+
      (node.fallback?'<div class="via">Matched by nearby filename</div>':'')+'</section>'+nested+'</li>'
  }
  return '<details open class="flow"><summary>Call flow · '+total+' entries</summary>'+
    '<div class="via">Predicted returns. Branches show possible calls.</div>'+
    '<ol>'+branch(flow.root)+'</ol>'+
    (flow.limited?'<aside>Partial tree. Some calls could not be included within the analysis limits.</aside>':'')+
    '<div class="tools">'+(total>6?'<button class="jump" id="expand">Expand all</button>':'')+
    '<button class="jump" id="flow">Refresh call flow</button></div></details>'
}

function overview(result,file,line,trusted){
  const {inputs,steps,notes,risks=[],highlights=[],preview}=result
  const origin=result.definition??result.range?.from??result.origin??steps[0]?.from
  const jump=origin===undefined?'':'<button class="jump" id="origin">'+esc(file)+' · L'+line(origin)+'</button>'
  const heading=result.name && result.title.length>52?result.name+'(…)':short(result.title)
  const known=inputs.filter(item=>item.includes(' ← ')).concat(inputs.filter(item=>!item.includes(' ← ') && item.includes('(default ')))
  const focus=steps.length>3?highlights:[]
  const pins=(items,key)=>items.map(({from,label},index)=>
    '<button class="pin" data-'+key+'="'+index+'"><small>L'+line(from)+'</small><span>'+esc(label)+'</span></button>').join('')
  const value=preview?.predicted
  let out='<div class="pair title"><h1>'+esc(heading)+'</h1>'+jump+'</div>'
  const purpose=result.docstring?.split(/\n\s*\n/)[0].replace(/\s+/g,' ') || result.decoratorSummary
  const summary=compactSummary(result)
  if(purpose && !/^\{[\w.]+\}/.test(purpose)){
    out+='<div class="via">'+(result.docstring?'From the docstring':'From the decorator')+'</div>'+
      '<p class="lead">'+esc(short(purpose,160))+'</p><p>'+esc(summary)+'</p>'
  }else out+='<p class="lead">'+esc(summary)+'</p>'
  if(!result.flow && known.length){
    out+='<div class="arguments">'+chips(known.slice(0,3).map(s=>short(s,60)))+
      (known.length>3?' <small>+'+(known.length-3)+' more</small>':'')+'</div>'
  }
  if(value!==undefined && !result.flow){
    const why=result.reason?(result.reason.endsWith('.')?result.reason:'Matched '+result.reason):''
    out+='<div class="answer"><span>Predicted result</span><b>'+esc(short(value,150))+'</b>'+
      (why?'<div>'+esc(short(why))+'</div>':'')+'</div>'
  }
  if(risks.length) out+='<h2>What to watch</h2>'+pins(risks,'risk')
  out+=notes.map(s=>'<aside>'+esc(s)+'</aside>').join('')
  if(!result.flow && focus.length) out+='<h2>Key lines</h2>'+pins(focus,'highlight')
  if(trusted && result.calls?.length) out+=flowHTML(result.flow)
  return out
}

function compactSummary(result){
  if(result.summary.length>110 && result.returns?.length && /^Has \d+ return paths\./.test(result.summary))
    return result.summary.split('. ')[0]+'. See possible results in More information.'
  return result.summary
}

function detailHTML(result,line,trusted){
  const {steps,inputs,calls=[],preview}=result
  if(result.ai || !steps.length && !result.range && !inputs.length) return ''
  const stepsHTML=steps.map(({from,label},i)=>
    '<button class="pin" data-index="'+i+'"><small>L'+line(from)+'</small><span>'+esc(label)+'</span></button>').join('')
  const callsHTML=calls.map((c,i)=>'<button class="call" data-call="'+i+'"><small>L'+line(c.offset)+'</small>→ '+esc(c.label)+'</button>').join('')
  return '<details class="details" '+(result.bytecode||result.more?'open':'')+'><summary>More information</summary>'+
    (result.caller?'<aside>Called from '+esc(result.caller)+'</aside>':'')+
    (result.name && result.title.length>52?'<code>'+esc(result.title)+'</code>':'')+
    (result.docstring?'<h2>From the docstring</h2><p>'+esc(result.docstring)+'</p>':'')+
    (compactSummary(result)!==result.summary?'<h2>Possible results</h2>'+chips([...new Set(result.returns)]):'')+
    (inputs.length?'<h2>Inputs</h2>'+chips(inputs):'')+
    previewHTML(preview)+
    (callsHTML?'<h2>Follow a call</h2>'+callsHTML+(result.omitted?'<aside>Showing up to eight supported calls.</aside>':''):'')+
    (stepsHTML?'<h2>Source steps · select a line to open</h2>'+stepsHTML:'')+
    (result.truncated?'<aside>Showing the first 32 steps. Select fewer lines for more detail.</aside>':'')+
    (trusted && result.range?bytecodeHTML(result.bytecode):'')+
    (trusted?'<button id="ai">Preview original editor selection for AI…</button>':'')+'</details>'
}

const css=`
body{max-width:720px;margin:auto;padding:22px clamp(12px,4vw,26px);line-height:1.5;overflow-wrap:anywhere;color:var(--vscode-foreground)}
header,h2{font-size:11px;letter-spacing:1.1px;text-transform:uppercase;color:var(--vscode-descriptionForeground)}
header,.pair,.tools,.action{display:flex;align-items:baseline;justify-content:space-between;gap:4px 14px;flex-wrap:wrap}
header b{font-weight:500;letter-spacing:.5px}
.title{margin:20px 0 9px}
h1{margin:0;font:600 1.32em var(--vscode-editor-font-family)}
h2{margin:19px 0 7px}
p{white-space:pre-wrap;margin:6px 0 12px}.lead{font-size:1.11em}
code{display:inline-block;background:var(--vscode-textCodeBlock-background);padding:3px 7px;margin:2px 2px 2px 0;border-radius:4px}
button{display:flex;align-items:baseline;width:100%;border:0;padding:9px 0;background:none;color:var(--vscode-textLink-foreground);text-align:left;cursor:pointer;line-height:inherit;font-family:inherit;font-size:inherit;overflow-wrap:anywhere}
button:hover{background:var(--vscode-list-hoverBackground)}
button:focus-visible,summary:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:2px}
.pin{color:inherit}.pin,.call{border-top:1px solid var(--vscode-panel-border)}
small{color:var(--vscode-textLink-foreground);min-width:43px}
span{white-space:pre-wrap;overflow-wrap:anywhere}
aside,.answer{border-left:2px solid var(--vscode-textLink-foreground);padding:4px 10px;margin:14px 0}
.answer{background:var(--vscode-textCodeBlock-background);padding:10px 12px}
.answer b{font:600 1.12em var(--vscode-editor-font-family);margin-left:12px}
.answer div,.via,footer,.values em{color:var(--vscode-descriptionForeground);font-size:12px}
footer{margin-top:22px}
table{border-collapse:collapse;width:100%;font-family:var(--vscode-editor-font-family)}
td,th{text-align:left;border-bottom:1px solid var(--vscode-panel-border);padding:6px}
td:last-child,.values strong{color:var(--vscode-textLink-foreground)}
details{margin-top:16px}summary{cursor:pointer;color:var(--vscode-textLink-foreground);padding:5px 0}
.details{border-top:1px solid var(--vscode-panel-border);padding-top:10px}
.details>summary,.flow>summary{font-weight:600}
.op{display:flex;border-left:2px solid var(--vscode-textLink-foreground);padding:4px 10px;margin:4px 0}
#ai,#bytecode{margin-top:12px;border-top:1px solid var(--vscode-panel-border)}
.action{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);width:auto;padding:7px 12px;margin:17px 0;border-radius:4px}
.action:hover{background:var(--vscode-button-secondaryHoverBackground)}
.flow ol{list-style:none;padding:0;margin:6px 0}
.flow ol ol{border-left:1px solid var(--vscode-textLink-foreground);margin-left:4px;padding-left:10px}
.flow li{position:relative;margin-top:8px}
.flow li li:before{content:'';position:absolute;left:-10px;top:19px;width:10px;border-top:1px solid var(--vscode-textLink-foreground)}
.flow section{padding:8px 11px;background:var(--vscode-textCodeBlock-background);border-radius:5px;border:1px solid var(--vscode-panel-border)}
.flow b,.values{font-family:var(--vscode-editor-font-family)}
.jump{width:auto;padding:0;font-size:12px}
.jump:hover{text-decoration:underline}
.values,.subtree{margin-top:4px}
.tools{padding-top:6px}
#stale{color:var(--vscode-editorWarning-foreground);border-color:currentColor}
[hidden]{display:none}
`
function render(result,file,line,trusted,history=[],stale=false) {
  const nonce=randomBytes(18).toString('hex')
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'">
<style nonce="${nonce}">${css}</style></head><body>
<header>Python’s Hood <b>${result.ai?'AI · UNVERIFIED':'OFFLINE'}</b></header>
<aside role="status" id="stale" ${stale?'':'hidden'}>Source changed. Explain again to update this view.<button id="refresh">Explain current selection</button></aside>
${history.length?'<button id="back">← Back to '+esc(history.at(-1))+'</button>':''}
${overview(result,file,line,trusted)}
${detailHTML(result,line,trusted)}
<footer>${result.ai?'Free model via OpenRouter. Check the answer against your code.':'Source snapshot · Code was not run.'}</footer>
<script nonce="${nonce}">
const api=acquireVsCodeApi()
const byId=id=>document.getElementById(id)
window.addEventListener('message',event=>{
  if(event.data==='stale') {
    byId('stale').hidden=false
    document.querySelectorAll('button:not(#refresh)').forEach(b=>b.disabled=true)
  }
})
document.querySelectorAll('button').forEach(button=>button.onclick=()=>{
  if(button.id==='expand'){
    const open=button.textContent==='Expand all'
    document.querySelectorAll('.subtree').forEach(group=>group.open=open)
    button.textContent=open?'Collapse branches':'Expand all'
    return
  }
  if(button.id==='flow'){
    button.textContent='Following calls…'
    button.disabled=true
  }
  if(button.id) return api.postMessage(button.id)
  const [kind]=Object.keys(button.dataset)
  const index=Number(button.dataset[kind])
  api.postMessage(kind==='index'?index:{[kind]:index})
})
</script></body></html>`
}
module.exports={render}
