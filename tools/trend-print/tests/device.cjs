const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto')
const files=new Map(),exportsObj={}
const mock={mkdirSync(){},writeFileSync(path,data){files.set(path,data)},readFileSync(path){return files.get(path)},existsSync(path){return files.has(path)}}
const ctx={process:{env:{LOCALAPPDATA:'/test',SystemRoot:'/example'},platform:'win32',versions:process.versions,execPath:'node.exe'},__dirname:'/test/bridge',console:{log(){}},module:exportsObj,Buffer,require(k){
 if(k==='node:fs')return mock
 if(k==='node:child_process')return {execFileSync:(cmd,args,o)=>{
  if(cmd.endsWith('reg.exe'))return Buffer.alloc(0)
  const script=args.at(-1)
  assert(!script.includes('[Console]::ReadToEnd()'),'ReadToEnd belongs to the input reader')
  assert(script.includes('[Console]::In.ReadToEnd()'))
  assert(script.includes('::CurrentUser'))
  assert.equal(o.stdio[0],'pipe')
  assert(!script.includes(o.input))
  const data=Buffer.from(o.input,'base64')
  const protect=args.at(-1).includes('::Protect(')
  if(!protect)assert.equal(data[0],1)
  const result=protect?Buffer.concat([Buffer.from([1,0,0,0]),data]):data.subarray(4)
  return Buffer.from(result.toString('base64'),'utf8')
 }}
 return require(k)
}}
vm.runInNewContext(fs.readFileSync('bridge/device.cjs','utf8')+';setup()',ctx)
const pub=JSON.parse(files.get('/test/TrendPrint-PUBLIC.json'))
assert.deepEqual(Object.keys(pub).sort(),['e','kty','n'])
const sample='sk-'+crypto.randomBytes(24).toString('hex')
const ciphertext=crypto.publicEncrypt({key:crypto.createPublicKey({key:pub,format:'jwk'}),oaepHash:'sha256'},Buffer.from(sample)).toString('base64')
files.set('/test/TrendPrint-LINK.json',JSON.stringify({ciphertext}))
assert(exportsObj.exports.getKey()===sample)
assert(JSON.parse(files.get('/test/TrendPrint/host.json')).allowed_origins[0]===exportsObj.exports.origin)
console.log('PASS disposable pairing and Chrome origin, Windows APIs mocked')

const device='/test/TrendPrint/device.dpapi'
const original=files.get(device)
assert.equal(original[0],1)
const legacy=Buffer.from(original.toString('base64'),'utf8')
files.set(device,legacy)
vm.runInNewContext('setup()',ctx)
assert.equal(files.get(device),legacy)
assert.equal(JSON.parse(files.get('/test/TrendPrint-PUBLIC.json')).n,pub.n)
assert(exportsObj.exports.getKey()===sample)
files.set(device,Buffer.alloc(0))
assert.throws(()=>vm.runInNewContext('setup()',ctx))
assert.equal(files.get(device).length,0)
console.log('PASS Windows stdout Buffer, new and legacy pairing, no overwrite on invalid file')
