'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {run,makeQueuePreparer}=require('../supervisor.cjs');
const {update,validate}=require('../rulebook.cjs');
const R=require('../reactions.cjs');
const hash='a'.repeat(64);
const rules={version:1,prices:{sample:{approved:true,approvalVersion:'synthetic',price:17,currency:'EGP',unit:'sheet',options:'بدون قص',pieceUnit:'piece',piecesPerUnit:50,rounding:'ceil'}},flyCustomers:[]};
const order={id:'SYN-123',customer:'TEST',category:'print',product:'مج',intent:'design',requiresDesign:true,requiresPhoto:true,designBrief:'صمم مج بصورة العميل مع قلب أحمر',requirements:{explicit:true,widthCm:20,heightCm:9}};
const messages=[{id:'m-syn',direction:'incoming',text:'عاوز تصميم مج 20x9',orderId:order.id}];
const assets=[{id:'img-1',role:'original',kind:'image',orderId:order.id},{id:'ref-1',role:'reference',kind:'image',orderId:order.id}];
test('intake delegates creative work only to regular ChatGPT specialist; no actual effects',()=>{
 const r=run({order,messages,assets},{rulebook:rules});
 assert.deepEqual(r.roles.map(x=>x.role),['whatsapp','design']);
 assert.ok(r.actions.some(a=>a.type==='dispatch_regular_chatgpt_design'));
 assert.equal(r.policy.customerSend,false);assert.equal(r.policy.machineOperation,false);
 assert.ok(r.actions.every(a=>a.execution==='PROPOSAL_ONLY'));
 assert.deepEqual(r.roleMarkers.map(r=>r.emoji),['👀','🎨']);
});
test('known price exact unit conversion; unresolved price held',()=>{
 const o={...order,intent:'price',quoteRequest:{priceKey:'sample',quantity:121,unit:'piece',options:'بدون قص'}};
 let r=run({order:o,messages:[{id:'m',direction:'incoming',text:'بكام؟'}]},{rulebook:rules});
 assert.equal(r.actions.find(a=>a.type==='draft_reply').payload.amount,51);
 r=run({order:{...o,quoteRequest:{...o.quoteRequest,options:'مع قص'}},messages:[{id:'m',direction:'incoming',text:'بكام؟'}]},{rulebook:rules});
 assert.equal(r.status,'hold');assert.equal(r.actions[0].payload.verified,false);
});
test('verified platform can propose creation without fabricating real order id',()=>{
 const o={customer:'TEST',category:'digital',sourceEventId:'synthetic-event'};
 const r=run({order:o,operation:{kind:'create',duplicateCheck:{verified:true,source:'TrendOS',sourceEventId:'synthetic-event',matches:[]}}});
 assert.equal(r.orderId,null);assert.equal(r.contextId,'synthetic-event');
 assert.equal(r.actions[0].type,'propose_create_order');assert.equal(r.actions[0].orderId,null);
});
test('status lookup goes to platform and exact verified status only',()=>{
 const r=run({order:{id:'SYN-2',verified:true,source:'TrendOS',status:'جاهز للاستلام',customer:'TEST',category:'print'},operation:{kind:'status'}});
 assert.equal(r.status,'ok');assert.equal(r.actions[0].type,'draft_status_reply');assert.match(r.actions[0].payload.text,/جاهز للاستلام/);
});
test('photo prep delegates 75 exact 6x9 to daily planner, not machine',()=>{
 const r=run({order:{id:'SYN-3',route:'digitalCouche',status:'READY',day:'2026-12-27',readyPrint:{verified:true,fileIds:['a']}},assets:[{id:'a',role:'print',verified:true,sha256:hash,sizeBytes:100,widthCm:6,heightCm:9,copies:75}],operation:{kind:'print',settings:{marginMm:2,gapMm:1}}});
 assert.equal(r.status,'ok');assert.equal(r.actions[0].type,'prepare_print_layout');
 assert.deepEqual(r.actions[0].payload.planMm.pages.map(p=>p.placements.length),[25,25,25]);
 assert.equal(r.actions[0].payload.bucket,'Hold');assert.equal(r.actions[0].payload.automaticPrint,false);
});
test('completed order explicitly marked stops duplicate design, platform mutation and print',()=>{
 const r=run({order:{...order,shopCompleted:true},messages,assets,operation:{kind:'design'}});
 assert.ok(!r.actions.some(a=>a.type==='dispatch_regular_chatgpt_design'));
 assert.equal(r.roleMarkers.length,0);
});
test('invalid action and cross-order proposal fail closed',()=>{
 const r=run({order,operation:{kind:'design'}},{roles:{design:()=>({role:'design',status:'ok',findings:[],needsOwner:[],actions:[{type:'send_message',orderId:order.id,payload:{}}]})}});
 assert.equal(r.status,'hold');assert.equal(r.actions.length,0);
 const x=run({order,operation:{kind:'design'}},{roles:{design:()=>({role:'design',status:'ok',findings:[],needsOwner:[],actions:[{type:'dispatch_regular_chatgpt_design',orderId:'WRONG',payload:{}}]})}});
 assert.equal(x.status,'hold');assert.equal(x.actions.length,0);
});
test('existing signed queue adapter stores review proposals only; scope mismatch held',async()=>{
 const job={id:'b',tenant:'t',phoneId:'p',peer:'123456',events:[{id:'m',text:'بكام؟',type:'text',verifiedTransport:true,phoneId:'p',peer:'123456'}]};
 const prep=makeQueuePreparer({resolveVerifiedContext:async()=>({batchId:'b',tenant:'t',phoneId:'p',peer:'123456',order:{id:'SYN-1',intent:'price',quoteRequest:{priceKey:'sample',quantity:121,unit:'piece',options:'بدون قص'}}}),rulebook:rules});
 const r=await prep(job);assert.equal(r.state,'HOLD');assert.equal(r.plan.supervisor.actions[0].payload.amount,51);
 const bad=await prep({...job,peer:'456789'});assert.equal(bad.state,'HOLD');assert.equal(bad.plan,undefined);
});
test('owner rule updates are versioned, never derived from customer messages',()=>{
 const changed=update(rules,{kind:'price',ownerConfirmed:true,ownerInstructionId:'owner-test-v2',expectedVersion:1,key:'sample',rule:{...rules.prices.sample,price:22}});
 assert.equal(changed.version,2);assert.equal(changed.prices.sample.price,22);assert.equal(changed.prices.sample.approvalVersion,'owner-test-v2');
 assert.throws(()=>update(rules,{kind:'price',key:'sample',rule:rules.prices.sample,expectedVersion:1}));
 assert.throws(()=>update(changed,{kind:'price',ownerConfirmed:true,ownerInstructionId:'stale',expectedVersion:1,key:'sample',rule:rules.prices.sample}));
});
test('role-specific reactions are proposal-only; final thumbs up gated on real complete receipts',()=>{
 let l=R.newLedger({orderId:'SYN-1',targetMessageId:'msg',requiredRoles:['whatsapp','platform','design','print']});
 const e=(kind,role,id,more={})=>({kind,role,id,orderId:'SYN-1',expectedRevision:l.revision,verified:true,...more});
 l=R.record(l,e('ROLE_CLAIMED','whatsapp','c1'));
 assert.equal(R.proposeReaction(l,{verifiedTargetMessageId:'msg'}).emoji,'👀');assert.equal(R.proposeReaction(l,{verifiedTargetMessageId:'other'}),null);
 assert.throws(()=>R.record(l,e('ORDER_WORK_COMPLETED',null,'bad',{source:'operator',actualWorkComplete:true})));
 for(const role of ['whatsapp','platform','design','print']){l=R.record(l,e('ROLE_COMPLETED',role,'done-'+role,{actualWorkComplete:true}));}
 assert.equal(R.proposeReaction(l,{verifiedTargetMessageId:'msg'}).emoji,'🖨️');
 l=R.record(l,e('ORDER_WORK_COMPLETED',null,'done',{source:'operator',actualWorkComplete:true}));
 const a=R.proposeReaction(l,{verifiedTargetMessageId:'msg'});
 assert.equal(a.emoji,'👍');assert.equal(a.mode,'PROPOSAL_ONLY');assert.equal(a.notDeliveryOrPayment,true);
});
test('durable role receipts maintain tenant isolation, deduplication and complete after restart',()=>{
 const {openLedger}=require('../ledger-store.cjs'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'role-ledger-test-'));const file=path.join(tmp,'ledger.sqlite');
 try {
  let q=openLedger(file,{tenant:'T1'});q.init({orderId:'SYN',targetMessageId:'m1',requiredRoles:['print']});
  const e={tenant:'T1',orderId:'SYN',id:'r1',verified:true,expectedRevision:0,kind:'ROLE_COMPLETED',role:'print',actualWorkComplete:true};
  assert.equal(q.apply(e).revision,1);assert.equal(q.apply(e).revision,1);q.close();
  q=openLedger(file,{tenant:'T1'});assert.equal(q.load('SYN').revision,1);
  const other=openLedger(file,{tenant:'T2'});assert.equal(other.load('SYN'),null);assert.throws(()=>other.apply(e));other.close();
  assert.throws(()=>q.apply({...e,id:'r2',expectedRevision:0}));
  q.apply({...e,id:'r3',expectedRevision:1,kind:'ORDER_WORK_COMPLETED',source:'operator'});
  assert.equal(q.propose('SYN',{verifiedTargetMessageId:'m1'}).emoji,'👍');q.close();
 } finally {fs.rmSync(tmp,{recursive:true,force:true});}
});
