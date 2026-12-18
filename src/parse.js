const {parser}=require('@lezer/python')

// Lezer expects one name after "with … as". A valid tuple or attribute
// there can break indentation recovery for every subsequent definition.
// Retry only at actual parser errors, preserving all original source offsets.
function parsePython(source){
  const tree=parser.parse(source)
  if(!/\bas\s+(?:\(|[a-zA-Z_]\w*\.)/.test(source)) return tree
  const edits=[]
  tree.iterate({enter(cursor){
    if(!cursor.type.isError) return
    const node=cursor.node
    if(node.parent?.name!=='WithStatement') return
    const prev=node.prevSibling
    const tuple=prev?.name==='as'
    if(!tuple && !(prev?.name==='VariableName' && prev.prevSibling?.name==='as')) return
    const from=tuple?node.from:prev.from
    const input=source.slice(from,from+512)
    const target=tuple
      ? /^\(\s*[A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)+\s*,?\s*\)(?=[ \t]*:)/.exec(input)
      : /^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+(?=[ \t]*:)/.exec(input)
    if(target) edits.push({from,to:from+target[0].length})
  }})
  if(!edits.length) return tree
  let end=0
  const pieces=[]
  for(const edit of edits){
    pieces.push(source.slice(end,edit.from),'_'.repeat(edit.to-edit.from))
    end=edit.to
  }
  pieces.push(source.slice(end))
  return parser.parse(pieces.join(''))
}
module.exports={parsePython}
