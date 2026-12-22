const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto')
const files=new Map(),exportsObj={}
const mock={mkdirSync(){},writeFileSync(path,data){files.set(path,data)},readFileSync(path){return files.get(path)},existsSync(path){return files.has(path)}}
const ctx={process:{env:{LOCALAPPDATA:'/test',SystemRoot:'/example'},platform:'win32',versions:process.versions,execPath:'node.exe'},__dirname:'/test/bridge',console:{log(){}},module:exportsObj,Buffer,require(k){
 if(k==='node:fs')return mock
 if(k==='node:child_process')return {execFileSync:(cmd,args,o)=>o.input}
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
