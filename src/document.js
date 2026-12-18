const {parsePython}=require('./parse')
const {analyze,LIMIT}=require('./analyze')

// One buffer for the panel, up to three during a call-flow request.
function parseCache(capacity=3){
  const entries=new Map()
  function parse(file,source){
    const item=entries.get(file)
    if(item && item.version===file.version && item.source===source) return item.tree
    if(!item && entries.size>=capacity) entries.delete(entries.keys().next().value)
    const tree=parsePython(source)
    entries.set(file,{version:file.version,source,tree})
    return tree
  }
  parse.clear=()=>entries.clear()
  return parse
}

function size(doc){
  return doc.offsetAt(doc.lineAt(doc.lineCount-1).range.end)
}

function read(doc){
  if(size(doc)>LIMIT) throw Error('Bytecode needs the full file. Choose a file up to 256K characters.')
  return doc.getText()
}

const SLICE_LIMIT=32768
function excerpt(doc,start,end){
  const first=doc.lineAt(doc.positionAt(start).line)
  const base=doc.offsetAt(first.range.start)
  let last=doc.lineAt(doc.positionAt(Math.max(start,end-1)).line)
  const header=/^(?:async\s+)?def\s+/.test(first.text.trimStart())
  let cut=false
  if(header && last.lineNumber===first.lineNumber){
    // Let the parser find the end. Closing parentheses, docstrings and continued
    // expressions can all be less indented than the body.
    for(let i=first.lineNumber+1;i<doc.lineCount;i++){
      const row=doc.lineAt(i)
      if(i-first.lineNumber>=300 || doc.offsetAt(row.range.end)-base>SLICE_LIMIT){cut=true;break}
      last=row
    }
  }
  if(doc.offsetAt(last.range.end)-base>SLICE_LIMIT)
    throw Error('For a large file, select a smaller block of up to 32K characters.')
  const source=doc.getText(first.range.with({end:last.range.end}))
  const result=analyze(source,start-base,Math.min(source.length,end-base))
  result.partial=true
  result.origin=base
  for(const group of [result.steps,result.highlights,result.risks]){
    for(const row of group||[]) row.from+=base
  }
  if(result.definition!==undefined) result.definition+=base
  if(result.lookup) result.lookup.offset+=base
  result.notes.unshift('Large file · Only these lines were analyzed. Other definitions and imports may be missing.')
  if(header && result.definition!==undefined && result.range.to>=source.trimEnd().length &&
     (cut || (end>start && last.lineNumber+1<doc.lineCount &&
      doc.lineAt(last.lineNumber+1).firstNonWhitespaceCharacterIndex>first.firstNonWhitespaceCharacterIndex))){
    result.summary='Partial function. Select the specific statements you want to understand.'
    // The bounded excerpt can end mid-expression even in a valid file.
    result.notes=result.notes.map(note=>note.startsWith('Incomplete syntax.')
      ? 'Incomplete excerpt. The selected lines may end in the middle of a statement.' : note)
  }
  // Never compile an excerpt as a module or propagate its values to other calls.
  result.calls=[]
  delete result.range
  delete result.preview
  return result
}

function analyzeDocument(doc,start,end,known,cache){
  if(size(doc)>LIMIT) return excerpt(doc,start,end)
  const source=doc.getText()
  return analyze(source,start,end,undefined,known,cache?.(doc,source))
}
module.exports={analyzeDocument,read,parseCache}
