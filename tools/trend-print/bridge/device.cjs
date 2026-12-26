'use strict'
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process')
const home=path.join(process.env.LOCALAPPDATA||__dirname,'TrendPrint')
const priv=path.join(home,'device.dpapi')
const id=crypto.createHash('sha256').update(Buffer.from(require('../extension/manifest.json').key,'base64')).digest('hex').slice(0,32).replace(/./g,c=>String.fromCharCode(97+parseInt(c,16)))
const origin='chrome-extension://'+id+'/'
const name='com.trendmall.print'
let stage='S01',extra=''
function decode(text){
 const b64=text.trim()
 if(!b64||b64.length%4||!/^[a-zA-Z0-9+/]+={0,2}$/.test(b64))throw Error('invalid output')
 return Buffer.from(b64,'base64')
}
function dpapi(input,op){
 const script=[
  '$ErrorActionPreference="Stop"',
  'try { Add-Type -AssemblyName System.Security } catch { exit 31 }',
  'try { $s=[Console]::In.ReadToEnd(); $b=[Convert]::FromBase64String($s) } catch { exit 32 }',
  'try { $r=[System.Security.Cryptography.ProtectedData]::'+op+'($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser) } catch { exit 33 }',
  'try { [Console]::Write([Convert]::ToBase64String($r)) } catch { exit 34 }'
 ].join('; ')
 try{
  const result=execFileSync(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',script],{input:input.toString('base64'),windowsHide:true,timeout:30000,stdio:['pipe','pipe','ignore']})
  extra='P35'
  const decoded=decode(result.toString('utf8'))
  extra=''
  return decoded
 }catch(err){
  if(!extra)extra=[31,32,33,34].includes(err.status)?'P'+err.status:err.code==='ENOENT'?'P30':err.code==='ETIMEDOUT'?'P36':'P39'
  throw Error('Windows protection step failed')
 }
}
function readProtected(blob){
 // Version 0.4.0 sometimes saved PowerShell's base64 output verbatim.
 if(!blob.length)throw Error('empty protected file')
 if(blob[0]===65)blob=decode(blob.toString('utf8'))
 const pem=dpapi(blob,'Unprotect')
 try{return crypto.createPrivateKey(pem)}finally{pem.fill(0)}
}
function privateKey(){return readProtected(fs.readFileSync(priv))}
function setup(){
 if(process.platform!=='win32'||Number(process.versions.node.split('.')[0])<22)throw Error('Windows and Node 22+ required')
 stage='S02'
 fs.mkdirSync(home,{recursive:true})
 if(!fs.existsSync(priv)){
  stage='S03'
  extra='K01'
  const k=crypto.generateKeyPairSync('rsa',{modulusLength:4096})
  const pem=Buffer.from(k.privateKey.export({format:'pem',type:'pkcs8'}))
  extra=''
  let protectedBytes
  try{protectedBytes=dpapi(pem,'Protect')}finally{pem.fill(0)}
  stage='S04'
  if(!crypto.createPublicKey(readProtected(protectedBytes)).equals(k.publicKey))throw Error('round trip')
  stage='S05'
  fs.writeFileSync(priv,protectedBytes,{flag:'wx'})
 }
 stage='S06'
 const {kty,n,e}=crypto.createPublicKey(privateKey()).export({format:'jwk'})
 stage='S07'
 const folder=path.dirname(__dirname)
 fs.writeFileSync(path.join(folder,'TrendPrint-PUBLIC.json'),JSON.stringify({kty,n,e}))
 const cmd=path.join(__dirname,'run.cmd'),manifest=path.join(home,'host.json')
 fs.writeFileSync(cmd,'@echo off\r\n"'+process.execPath.replaceAll('%','%%')+'" "%~dp0host.cjs" "%~1"\r\n')
 fs.writeFileSync(manifest,JSON.stringify({name,description:'Trend Print local bridge',path:cmd,type:'stdio',allowed_origins:[origin]}))
 stage='S08'
 execFileSync(path.join(process.env.SystemRoot,'System32','reg.exe'),['add','HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\'+name,'/ve','/t','REG_SZ','/d',manifest,'/f'],{stdio:'ignore'})
 console.log('Ready. Chrome ID: '+id+'\nSend only TrendPrint-PUBLIC.json for pairing.')
}
function getKey(){
 try{
 const file=path.join(path.dirname(__dirname),'TrendPrint-LINK.json')
 const {ciphertext}=JSON.parse(fs.readFileSync(file,'utf8'))
 const value=crypto.privateDecrypt({key:privateKey(),oaepHash:'sha256',padding:crypto.constants.RSA_PKCS1_OAEP_PADDING},Buffer.from(ciphertext,'base64')).toString()
 if(!/^sk-[A-Za-z0-9_.-]{20,}$/.test(value))throw Error()
 return value
 }catch{throw Error('key')}
}
if(require.main===module)try{setup()}catch{
 const stages={S01:'Windows and Node 22+ required',S02:'Windows profile folder',S03:'PowerShell / Windows protection',S04:'Windows protection self-test',S05:'Save device identity',S06:'Read existing identity. Use the original Windows account. Do not delete files.',S07:'Write installation files. Extract to a writable folder.',S08:'Register Chrome host for current user'}
 console.error('Trend Print 0.4.2 | '+stage+(extra?' / '+extra:'')+' | '+stages[stage]+' | Node '+process.versions.node)
 process.exitCode=1
}
module.exports={origin,getKey}
