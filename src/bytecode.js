const {execFile}=require('node:child_process')
const path=require('node:path')

function meaning(op,arg) {
  if(op.startsWith('RETURN_CONST')) return 'Return this constant to the caller.'
  if(op.startsWith('RETURN')) return 'Send the result back to the caller.'
  if(op.startsWith('LOAD_CONST')) return 'Put a constant on the stack.'
  if(op.startsWith('LOAD_ATTR')) return 'Read an attribute from an object.'
  if(op.startsWith('LOAD_')) return 'Load a value for the next operation.'
  if(op.startsWith('STORE_')) return 'Save the result in the named location.'
  if(op.startsWith('CALL')) return 'Call the function with the prepared arguments.'
  if(op==='PRECALL') return 'Prepare the function call.'
  if(op==='PUSH_NULL') return 'Mark the start of a call on the stack.'
  if(op==='RESUME') return 'Enter or resume this block.'
  if(op==='COMPARE_OP') return 'Compare the two values.'
  if(op.includes('JUMP')) return 'Change which instruction runs next, as indicated.'
  if(op==='FOR_ITER') return 'Get the next item or leave the loop.'
  if(op==='GET_ITER') return 'Get an iterator for this loop.'
  if(op==='BINARY_OP'||op.startsWith('BINARY_')) {
    const symbol=arg||op.slice(7)
    return 'Combine two values using '+symbol+'.'
  }
  return ''
}

function disassemble(request,python) {
  if(python && !path.isAbsolute(python)) throw Error('Set Python’s Hood › Python Path to an absolute interpreter path.')
  const executable=python || (process.platform==='win32'?'python.exe':'python3')
  return new Promise((resolve,reject)=>{
    const proc=execFile(executable,['-I','-S','-B',path.join(__dirname,'bytecode.py')],
      {cwd:__dirname,timeout:3500,maxBuffer:128*1024,windowsHide:true},(err,out)=>{
        if(err) return reject(Error(err.killed?'Bytecode timed out.':'Set Python’s Hood › Python Path to a working CPython 3.9+ executable.'))
        try{
          const data=JSON.parse(out)
          if(data.error) return reject(Error(data.error))
          data.rows=data.rows.map(([line,offset,op,arg])=>({line,offset,op,arg,help:meaning(op,arg)}))
          resolve(data)
        }catch{reject(Error('The interpreter did not return readable bytecode.'))}
      })
    proc.stdin.on('error',()=>{}) // execFile reports launch failures in its callback.
    proc.stdin.end(JSON.stringify(request))
  })
}
module.exports={disassemble,meaning}
