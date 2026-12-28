'use strict'
// Offline state engine. Transport, image renderer and filesystem adapters must
// validate their own inputs before calling it. No WhatsApp or production I/O.
const {createHash}=require('node:crypto')
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const validId=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(s)
const providerId=s=>typeof s==='string'&&s.length<=512&&/^[A-Za-z0-9_.+=\/:-]+$/.test(s)
const proofHash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
const exactApproval=s=>typeof s==='string'&&/^(?:اعتمد|اعتمدت|موافق|موافقة|تمام اعتمد|تمام اطبع|اطبع|approved)$/iu.test(s.trim().replace(/[.!،]+$/u,'').trim())
function createOrder(id,peer){
 if(!validId(id)||typeof peer!=='string'||!peer.trim())throw Error('invalid identity')
 return {id,peer,state:'HOLD',reason:'ناقص التفاصيل',version:0,proof:null,approval:null,seen:[]}
}
function transition(order,event){
 if(!event||!providerId(event.id))throw Error('invalid event')
 if(order.seen.includes(event.id))return order
 if(event.peer!==order.peer)return order
 const next={...order,seen:[...order.seen,event.id]}
 const hold=reason=>({...next,state:'HOLD',reason,proof:null,approval:null})
 switch(event.type){
 case 'DETAILS_CHANGED':
 case 'REVISION_REQUESTED':
  return hold(event.type==='REVISION_REQUESTED'?'العميل طلب تعديل':'وصلت تفاصيل أو صور جديدة')
 case 'CANCELLED':
  return {...hold('العميل ألغى الطلب'),state:'CANCELLED'}
 case 'PROOF_GENERATED':
  if(order.state!=='HOLD'||!proofHash(event.proofHash)||!proofHash(event.printHash)||event.qualityPassed!==true||event.detailsVerified!==true)return {...next,state:'HOLD',reason:'راجع الجودة أو التفاصيل',proof:null,approval:null}
  return {...next,state:'REVIEW',reason:'البروفة جاهزة للإرسال',version:order.version+1,proof:{hash:event.proofHash,printHash:event.printHash,messageId:null},approval:null}
 case 'PROOF_SENT':
  if(order.state!=='REVIEW'||event.version!==order.version||event.proofHash!==order.proof.hash||!providerId(event.messageId)||event.verifiedTransport!==true)return next
  return {...next,state:'AWAITING_APPROVAL',reason:'في انتظار اعتماد العميل',proof:{...order.proof,messageId:event.messageId}}
 case 'CUSTOMER_REPLY':
  if(order.state!=='AWAITING_APPROVAL')return next
  if(event.verifiedTransport!==true||event.replyTo!==order.proof.messageId||!exactApproval(event.text))return hold('رد غير مؤكد أو يحتاج مراجعة')
  return {...next,state:'READY',reason:'العميل اعتمد البروفة الحالية',approval:{eventId:event.id,version:order.version,proofHash:order.proof.hash}}
 default: throw Error('unknown event')
 }
}
// A spool adapter may export only the exact original print bytes that were
// reviewed with the approved proof. Never use the downsized preview for print.
function readyFile(order,bytes){
 if(order.state!=='READY'||!order.approval||order.approval.version!==order.version||order.approval.proofHash!==order.proof?.hash||hash(bytes)!==order.proof.printHash)throw Error('not approved / print file mismatch')
 return {folder:'Ready/'+order.id+'/v'+order.version,sha256:order.proof.printHash}
}
module.exports={createOrder,transition,readyFile,hash,exactApproval}
