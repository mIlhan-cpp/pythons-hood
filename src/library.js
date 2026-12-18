// Show a conditional reference for explicit standard-library imports only.
const guides = new Map([
  ['json.loads','Decodes JSON text or bytes into a Python value. Invalid JSON can raise JSONDecodeError.'],
  ['json.dumps','Turns a Python value into JSON text. Unsupported values can raise TypeError.'],
  ['json.load','Reads a JSON document from a file-like object and decodes it.'],
  ['json.dump','Writes a value as JSON to a file-like object. This may change a file.'],
  ['math.sqrt','Returns the real square root. A negative input raises ValueError.'],
  ['math.ceil','Rounds up to the nearest integer. For example, −2.3 becomes −2.'],
  ['math.floor','Rounds down to the nearest integer. For example, −2.3 becomes −3.'],
  ['os.getenv','Reads an environment variable. If missing, returns the default or None.'],
  ['re.search','Looks anywhere in the text for the first match. Returns a match object or None.'],
  ['re.match','Checks for a match at the start of the text. Returns a match object or None.'],
  ['re.findall','Collects non-overlapping matches. Capturing groups determine what each item contains.'],
  ['csv.reader','Creates an iterator over rows of CSV data. Each row is usually a list of strings.']
])
function reference(tree, target, text, offset) {
  const [root,member,extra]=text(target).split('.')
  if(extra || !/^\w+$/.test(root)) return
  let origin
  for(let n=tree.topNode.firstChild;n && n.from<offset;n=n.nextSibling){
    if(n.name!=='ImportStatement') continue
    const m=/^(?:from (\w+) )?import (\w+)(?: as (\w+))?$/.exec(text(n))
    if(m && (m[3]||m[2])===root) origin=[m[1],m[2],member].filter(Boolean).join('.')
  }
  if(!guides.has(origin)) return
  // A repeated name could indicate reassignment, parameter shadowing or another import.
  let ambiguous=false
  tree.iterate({to:offset,enter(node){
    if(node.name==='VariableName' && node.from<offset && text(node)===root){
      const parent=node.node.parent
      if(parent?.name==='ImportStatement'||parent?.name==='MemberExpression'||
        parent?.name==='CallExpression' && parent.firstChild.from===node.from) return
      ambiguous=true
    }
  }})
  if(!ambiguous) return {origin,description:guides.get(origin)}
}
module.exports={reference}
