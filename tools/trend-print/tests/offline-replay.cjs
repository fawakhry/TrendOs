'use strict'
// Self-contained replay demo. Synthetic input only; never points to a printer,
// production directory, existing customer export or external service.
const assert=require('node:assert/strict')
const fs=require('node:fs'), os=require('node:os'), path=require('node:path')
const {createOrder,transition,hash,readyFile}=require('../bridge/approval-workflow.cjs')
const {reconcile}=require('../bridge/analyze.cjs')
const root=fs.mkdtempSync(path.join(os.tmpdir(),'trend-print-demo-'))
const tenant='DEMO_TENANT',peer='SYNTHETIC_PEER',source='SYNTHETIC_EXPORT'
const reference='data:image/jpeg;base64,AAAA',monogram='data:image/jpeg;base64,BBBB'
const parts=[{id:1,group:1,text:'بصمة 30x40 الأسماء التجريبية'},
 {id:2,group:1,image:reference},{id:3,group:2,image:monogram}]
const draft={items:[{product:'بصمة',size:'30x40',caption:'',instructions:'استعمال الحروف المرسلة',missing:'',
 textIds:[1],printIds:[],referenceIds:[2],assetIds:[3]}],review:'',timing:''}
const item=reconcile(draft,parts).items[0]
assert.deepEqual(item.referenceIds,[2]);assert.deepEqual(item.assetIds,[3]);assert.deepEqual(item.printIds,[])
const evidence={reference:source+'#2',artwork:source+'#3',text:source+'#1'}
const readyRoot=path.join(root,tenant,'Ready')
const holdRoot=path.join(root,tenant,'Hold')
fs.mkdirSync(readyRoot,{recursive:true});fs.mkdirSync(holdRoot,{recursive:true})
let order=createOrder('BOARD-01',peer)
const other=createOrder('OTHER-01',peer)
let seq=0
const print=Buffer.from('SYNTHETIC PRINT BYTES — NOT A RENDERED DESIGN')
const preview=Buffer.from('SYNTHETIC PROOF')
const proofHash=hash(preview),printHash=hash(print)
// The caller MUST bind tenant and item explicitly before invoking the state engine.
function replay(event){
 if(event.tenant!==tenant||event.orderId!==order.id||event.source!==source)return order
 order=transition(order,event)
 return order
}
function ev(type,props={}){
 return {id:'demo-'+(++seq),type,peer,tenant,orderId:order.id,source,...props}
}
function makeProof(v){
 replay(ev('PROOF_GENERATED',{proofHash,printHash,qualityPassed:true,detailsVerified:true}))
 replay(ev('PROOF_SENT',{version:order.version,proofHash,messageId:'wamid.proof-'+v,verifiedTransport:true}))
}
function putHold(){
 const file=path.join(holdRoot,order.id+'.json')
 fs.writeFileSync(file,JSON.stringify({order:order.id,version:order.version,state:order.state,reason:order.reason,evidence},null,2))
}
function exportReady(current){
 const approved=readyFile(current,print),target=path.join(root,tenant,approved.folder)
 fs.mkdirSync(path.dirname(target),{recursive:true})
 if(fs.existsSync(target)){
  const recorded=JSON.parse(fs.readFileSync(path.join(target,'manifest.json'),'utf8'))
  assert.equal(recorded.approval,current.approval.eventId)
  assert.equal(hash(fs.readFileSync(path.join(target,'print.demo'))),approved.sha256)
  return target
 }
 const stage=fs.mkdtempSync(path.join(root,'stage-'))
 fs.writeFileSync(path.join(stage,'print.demo'),print,{flag:'wx'})
 fs.writeFileSync(path.join(stage,'manifest.json'),JSON.stringify({tenant,order:current.id,version:current.version,approval:current.approval.eventId,proofHash,printHash,evidence},null,2),{flag:'wx'})
 fs.renameSync(stage,target)
 return target
}
try{
 // An archived "final" alone is not a customer approval.
 makeProof(1);assert.throws(()=>exportReady(order))
 const change=ev('CUSTOMER_REPLY',{replyTo:'wamid.proof-1',text:'تمام بس كبّر الاسم',verifiedTransport:true})
 replay(change);assert.equal(order.state,'HOLD');putHold()
 assert.equal(fs.readdirSync(readyRoot).length,0)
 makeProof(2)
 replay(ev('CUSTOMER_REPLY',{replyTo:'wamid.proof-1',text:'اعتمد',verifiedTransport:true}))
 assert.equal(order.state,'HOLD');putHold()
 assert.equal(fs.readdirSync(readyRoot).length,0)
 // The stale reply invalidated the review; a new current proof is required.
 makeProof(3)
 const approved=ev('CUSTOMER_REPLY',{replyTo:'wamid.proof-3',text:'اعتمد',verifiedTransport:true})
 replay({...approved,orderId:other.id});assert.equal(order.state,'AWAITING_APPROVAL')
 replay({...approved,tenant:'DIFFERENT_TENANT'});assert.equal(order.state,'AWAITING_APPROVAL')
 replay(approved);const first=exportReady(order)
 replay(approved);const second=exportReady(order)
 assert.equal(first,second);assert.equal(fs.readdirSync(path.join(readyRoot,order.id)).length,1)
 assert.equal(hash(fs.readFileSync(path.join(first,'print.demo'))),printHash)
 assert.equal(other.state,'HOLD')
 assert(!fs.existsSync(path.join(readyRoot,other.id)))
 console.log('PASS reference + monogram joined as one item; archived final, revision and stale approval held; tenant and item isolation; current approval + preflight wrote exactly one synthetic Ready file')
}finally{
 // Remove only the temporary directory created by this test.
 fs.rmSync(root,{recursive:true,force:true})
}
