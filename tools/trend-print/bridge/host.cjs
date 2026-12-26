'use strict'
const {origin,getKey}=require('./device.cjs')
const {analyze}=require('./analyze.cjs')
function reply(data){
 const body=Buffer.from(JSON.stringify(data)),size=Buffer.alloc(4)
 size.writeUInt32LE(body.length);process.stdout.write(Buffer.concat([size,body]))
}
async function handle(data,resolveKey=getKey,run=analyze){
 try{
 if(data?.action!=='analyze')throw Error('input')
 return {ok:true,plan:await run(data.parts,resolveKey())}
 }catch(e){return {ok:false,error:/^(key|quota|http\d+|mapping|input|limit|image|incomplete|format)$/.test(e.message)?e.message:'network'}}
}
if(require.main===module){
 if(process.argv[2]!==origin)process.exit(1)
 let buf=Buffer.alloc(0)
 process.stdin.on('data',async chunk=>{
  buf=Buffer.concat([buf,chunk])
  if(buf.length<4)return
  const length=buf.readUInt32LE(0)
  if(length>5100000){process.stdin.pause();reply({ok:false,error:'limit'});return}
  if(buf.length<4+length)return
  process.stdin.pause()
  try{reply(await handle(JSON.parse(buf.subarray(4,4+length).toString())))}catch{reply({ok:false,error:'input'})}
 })
}
module.exports={handle}
