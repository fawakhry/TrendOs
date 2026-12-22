'use strict'
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process')
const home=path.join(process.env.LOCALAPPDATA||__dirname,'TrendPrint')
const priv=path.join(home,'device.dpapi')
const id=crypto.createHash('sha256').update(Buffer.from(require('../extension/manifest.json').key,'base64')).digest('hex').slice(0,32).replace(/./g,c=>String.fromCharCode(97+parseInt(c,16)))
const origin='chrome-extension://'+id+'/'
const name='com.trendmall.print'
function dpapi(input,op){
 const script='Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::ReadToEnd()); [Console]::Write([Convert]::ToBase64String([System.Security.Cryptography.ProtectedData]::'+op+'($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser)))'
 return Buffer.from(execFileSync(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',script],{input:input.toString('base64'),windowsHide:true,stdio:['pipe','pipe','ignore']}),'base64')
}
function privateKey(){return crypto.createPrivateKey(dpapi(fs.readFileSync(priv),'Unprotect'))}
function setup(){
 if(process.platform!=='win32'||Number(process.versions.node.split('.')[0])<22)throw Error('Windows and Node 22+ required')
 fs.mkdirSync(home,{recursive:true})
 if(!fs.existsSync(priv)){
  const k=crypto.generateKeyPairSync('rsa',{modulusLength:4096})
  fs.writeFileSync(priv,dpapi(Buffer.from(k.privateKey.export({format:'pem',type:'pkcs8'})),'Protect'),{flag:'wx'})
 }
 const {kty,n,e}=crypto.createPublicKey(privateKey()).export({format:'jwk'})
 const folder=path.dirname(__dirname)
 fs.writeFileSync(path.join(folder,'TrendPrint-PUBLIC.json'),JSON.stringify({kty,n,e}))
 const cmd=path.join(__dirname,'run.cmd'),manifest=path.join(home,'host.json')
 fs.writeFileSync(cmd,'@echo off\r\n"'+process.execPath.replaceAll('%','%%')+'" "%~dp0host.cjs" "%~1"\r\n')
 fs.writeFileSync(manifest,JSON.stringify({name,description:'Trend Print local bridge',path:cmd,type:'stdio',allowed_origins:[origin]}))
 execFileSync('reg.exe',['add','HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\'+name,'/ve','/t','REG_SZ','/d',manifest,'/f'],{stdio:'ignore'})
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
if(require.main===module)try{setup()}catch{console.error('Setup failed. Use Node 22+ on Windows and extract the complete folder first.');process.exitCode=1}
module.exports={origin,getKey}
