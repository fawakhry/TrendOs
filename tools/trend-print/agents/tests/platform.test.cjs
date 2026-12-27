'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const P=require('../roles/platform.cjs'), h='a'.repeat(64),f='b'.repeat(64)
const order=(status,extra={})=>({id:'900-01',verified:true,source:'TrendOS',customer:'TEST',category:'photo',status,revision:3,...extra})
const move=(o,to,evidence)=>P.run({order:o,operation:{kind:'transition',targetStatus:to,evidence}})
const proof={version:2,proof:{hash:h,printHash:f,messageId:'msg-123'},approval:{version:2,proofHash:h,eventId:'reply-123'},printFileVerified:true,currentPrintHash:f}
test('unverified status never becomes a factual reply',()=>{
 assert.equal(P.run({order:order('READY_PICKUP',{verified:false}),operation:{kind:'status'}}).status,'hold')
 assert.equal(P.run({order:order('READY_PICKUP',{source:'chat'}),operation:{kind:'status'}}).actions.length,0)
})
test('verified status reply precisely identifies pickup, not delivery/payment',()=>{
 const r=P.run({order:order('جاهز للاستلام'),messages:[{shopCompleted:true}],operation:{kind:'status'}})
 assert.equal(r.actions[0].type,'draft_status_reply');assert.match(r.actions[0].payload.text,/جاهز للاستلام/);assert.doesNotMatch(r.actions[0].payload.text,/تم التسليم|دفع/);assert.equal(r.actions[0].payload.requiresOwnerApproval,true)
})
test('ID mismatch and unknown state are held',()=>{
 assert.equal(P.run({order:order('NEW'),operation:{kind:'status',orderId:'other'}}).status,'hold')
 assert.equal(P.run({order:order('DONE')}).status,'hold')
})
test('create requires verified no-match check bound to source event',()=>{
 const o={customer:'synthetic',category:'digital',sourceEventId:'wamid.test'}
 const op={kind:'create'}
 assert.equal(P.run({order:o,operation:op}).status,'hold')
 const duplicateCheck={verified:true,source:'TrendOS',sourceEventId:'wamid.test',matches:[]}
 const r=P.run({order:o,operation:{...op,duplicateCheck}})
 assert.equal(r.actions[0].type,'propose_create_order')
 assert.equal(r.actions[0].payload.idempotencyKey,'trendos-create:wamid.test')
 assert.equal(P.run({order:o,operation:{...op,duplicateCheck:{...duplicateCheck,matches:['123']}}}).status,'hold')
 assert.equal(P.run({order:order('NEW'),operation:op}).actions.length,0)
})
test('current exact proof and print hash required, even approval exists',()=>{
 assert.equal(move(order('AWAITING_APPROVAL',proof),'READY_PRINT').actions[0].type,'propose_status_transition')
 assert.equal(move(order('AWAITING_APPROVAL',{...proof,version:3}),'READY_PRINT').status,'hold')
 assert.equal(move(order('AWAITING_APPROVAL',{...proof,currentPrintHash:h}),'READY_PRINT').status,'hold')
 assert.equal(move(order('AWAITING_APPROVAL',{...proof,approval:{...proof.approval,revoked:true}}),'READY_PRINT').status,'hold')
})
test('validated direct print only with explicit customer approval + exact artifact',()=>{
 const o=order('NEW',{designRequired:false,currentPrintHash:f,printFileVerified:true,printReady:{verified:true,detailsVerified:true,customerApproved:true,sha256:f}})
 assert.equal(move(o,'READY_PRINT').status,'ok')
 assert.equal(move({...o,printReady:{...o.printReady,customerApproved:false}},'READY_PRINT').status,'hold')
})
test('production/pickup/delivery require independent verified evidence',()=>{
 assert.equal(move(order('READY_PRINT',proof),'IN_PRODUCTION').status,'hold')
 assert.equal(move(order('PRINTED'),'READY_PICKUP').status,'hold')
 assert.equal(move(order('READY_PICKUP',{shopCompleted:true}),'DELIVERED').status,'hold')
 const evidence={verified:true,source:'TrendOS',orderId:'900-01',id:'synthetic-delivery',kind:'PICKUP_CONFIRMED'}
 assert.equal(move(order('READY_PICKUP'),'DELIVERED',evidence).actions[0].payload.to,'DELIVERED')
 assert.equal(move(order('READY_PICKUP'),'DELIVERED',{...evidence,orderId:'other'}).status,'hold')
})
test('archive only delivered, repeated operation no-op, expected state persisted',()=>{
 assert.equal(move(order('READY_PICKUP'),'ARCHIVED').status,'hold')
 const r=move(order('DELIVERED'),'ARCHIVED')
 assert.equal(r.actions[0].payload.preconditions.expectedCurrentStatus,'DELIVERED')
 assert.equal(r.actions[0].payload.preconditions.expectedRevision,3)
 assert.equal(move(order('ARCHIVED'),'ARCHIVED').actions.length,0)
})
