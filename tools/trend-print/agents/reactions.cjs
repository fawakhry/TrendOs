'use strict';
// Per-order role history stays separate from WhatsApp's one visible reaction.
const MARK=Object.freeze({whatsapp:'👀',platform:'🧾',design:'🎨',print:'🖨️'});
const safeId=s=>typeof s==='string'&&s.trim().length>0&&s.length<=200;
function roleMarkers({order,results,completed=false}){
 if(completed||!Array.isArray(results))return [];
 return results.filter(r=>MARK[r.role]).map(r=>({orderId:order.id??null,role:r.role,emoji:MARK[r.role],stage:r.status==='hold'?'needs_review':'proposal_ready',source:'supervisor',externalReaction:false}));
}
function newLedger({orderId,requiredRoles,targetMessageId}){
 if(!safeId(orderId)||!Array.isArray(requiredRoles)||!requiredRoles.length||requiredRoles.some(r=>!MARK[r])||new Set(requiredRoles).size!==requiredRoles.length)throw Error('invalid role ledger');
 return {orderId,requiredRoles:[...requiredRoles],targetMessageId:targetMessageId||null,revision:0,roleHistory:[],completed:false,seen:[]};
}
function record(ledger,event){
 if(!event||!safeId(event.id)||event.orderId!==ledger.orderId||event.verified!==true)throw Error('unverified or cross-order receipt');
 if(ledger.seen.includes(event.id))return ledger;
 if(ledger.completed)throw Error('completed order cannot be reopened by a reaction');
 if(event.expectedRevision!==ledger.revision)throw Error('stale reaction ledger');
 let next=structuredClone(ledger);
 if(event.kind==='ROLE_CLAIMED'||event.kind==='ROLE_COMPLETED'){
  if(!next.requiredRoles.includes(event.role))throw Error('wrong specialist');
  if(event.kind==='ROLE_COMPLETED'&&event.actualWorkComplete!==true)throw Error('proposal is not completed work');
  next.roleHistory.push({role:event.role,emoji:MARK[event.role],kind:event.kind,evidenceId:event.id});
 }else if(event.kind==='ORDER_WORK_COMPLETED'){
  if(event.source!=='operator'&&event.source!=='verified_platform')throw Error('completion must come from operator or authoritative platform');
  if(event.actualWorkComplete!==true||!next.requiredRoles.every(r=>next.roleHistory.some(h=>h.role===r&&h.kind==='ROLE_COMPLETED')))throw Error('not all required work completed');
  next.completed=true;next.completionEvidenceId=event.id;
 }else throw Error('invalid receipt');
 next.seen.push(event.id);next.revision++;
 return next;
}
function proposeReaction(ledger,{verifiedTargetMessageId}={}){
 if(!safeId(ledger.targetMessageId)||verifiedTargetMessageId!==ledger.targetMessageId)return null;
 if(ledger.completed)return {type:'propose_whatsapp_reaction',orderId:ledger.orderId,messageId:ledger.targetMessageId,emoji:'👍',kind:'work_completed',notDeliveryOrPayment:true,mode:'PROPOSAL_ONLY'};
 const last=ledger.roleHistory.at(-1);
 return last?{type:'propose_whatsapp_reaction',orderId:ledger.orderId,messageId:ledger.targetMessageId,emoji:last.emoji,kind:'role_marker',mode:'PROPOSAL_ONLY'}:null;
}
module.exports={MARK,roleMarkers,newLedger,record,proposeReaction};
