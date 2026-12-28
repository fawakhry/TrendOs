'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const B=require('../bashkateb.cjs'),{openBashkatebLedger}=require('../bashkateb-ledger.cjs');
const {createScope,changeScope}=require('../roles/saadoun.cjs');
const h=x=>x.repeat(64),px=mm=>Math.round(mm*300/25.4);
const context={tenant:'Tenant001',accountId:'shop-demo',groupId:'120000000000001@g.us',customerId:'customer-demo-a',groupVerified:true,transportVerified:true,customerVerified:true};
const groupScope={tenant:context.tenant,accountId:context.accountId,groupId:context.groupId};
function order(extra={}){
 return {...groupScope,customerId:context.customerId,id:'SYN-001',customer:'SYNTHETIC SAME DISPLAY NAME',version:2,verified:true,source:'TrendOS',bindingVerified:true,customerVerified:true,category:'digital',status:'NEW',expectedAssetsVerified:true,...extra};
}
function linked(o){return {...groupScope,customerId:o.customerId,orderId:o.id,orderVersion:o.version};}
function msg(o,id='m1',text='مطلوب تجهيز الملف',extra={}){
 return {...linked(o),id,text,direction:'inbound',type:'document',verifiedTransport:true,...extra};
}
function asset(o,id='a1',sourceMessageId='m1',sha256=h('a'),extra={}){
 return {...linked(o),id,sourceMessageId,sha256,sizeBytes:100,role:'print',verified:true,validated:true,reopened:true,formatVerified:true,inspectionSource:'trusted_media_verifier',...extra};
}
function line(a,extra={}){return {assetId:a.id,sourceMessageId:a.sourceMessageId,hash:a.sha256,role:a.role,quantity:1,...extra};}
function design(){
 const o=order({intent:'design',requiresDesign:true,requiresPhoto:true,product:'مج',designBrief:'صمم مج بالصورة الأصلية',requirements:{explicit:true,widthCm:21,heightCm:9,quantity:1}});
 const a=asset(o,'a1','m1',h('a'),{role:'original'}),r=asset(o,'ref1','m2',h('b'),{role:'reference'});
 o.expectedAssets=[line(a),line(r)];
 return {context:{...context},order:o,assets:[a,r],messages:[msg(o,'m1'),msg(o,'m2')]};
}
function fly(){
 const o=order({intent:'ready_print',readyFileProvided:true,requirements:{explicit:true,widthCm:20,heightCm:30,quantity:1,material:'photo'}});
 const a=asset(o,'a1','m1',h('a'),{hash:h('a'),printReady:true,physicalSpecVerified:true,format:'pdf',mime:'application/pdf',widthCm:20,heightCm:30,quantity:1,material:'photo'});
 o.expectedAssets=[line(a)];
 const scope=changeScope(createScope({tenant:context.tenant,accountId:context.accountId}),{...groupScope,action:'add',ownerAuthorized:true,verifiedIdentity:true,ownerApprovalId:'syn-owner',approvalVersion:'v1',route:'طباعة على الطاير'});
 return {context:{...context},scope,order:o,assets:[a],messages:[msg(o,'m1','اطبع الملف الجاهز')]};
}
function dtf(){
 const o=order({route:'dtf',category:'dtf',status:'READY_PRINT',state:'READY',day:'2026-12-28',requirements:{explicit:true,quantity:3}});
 const w=300,hg=400,sha256=h('a'),pixelWidth=px(w),pixelHeight=px(hg);
 const a=asset(o,'a1','m1',sha256,{format:'png',mime:'image/png',widthMm:w,heightMm:hg,pixelWidth,pixelHeight,dpiX:300,dpiY:300,alpha:{decoded:true,sha256,channelPresent:true,min:0,max:255,transparentPixels:100,nonTransparentPixels:pixelWidth*pixelHeight-100,fakeBackgroundExcluded:true}});
 o.expectedAssets=[line(a,{sourceHash:a.sha256,widthMm:w,heightMm:hg,quantity:3,backgroundRemoval:false})];
 const command={...groupScope,intent:'dtf_prepare',ownerAuthorized:true,source:'verified_owner_command',commandId:'cmd1',orderId:o.id,orderVersion:o.version};
 return {context:{...context},order:o,assets:[a],messages:[msg(o)],command,mediaSettings:{verified:true,source:'verified_owner_media_settings',widthMm:600,heightMm:1000,marginMm:5,gapMm:3}};
}
function plan(i,target){
 const r=B.run(i);assert.equal(r.status,'ok',JSON.stringify(r.needsOwner));assert.equal(r.target,target);
 assert.equal(r.disposition,'HANDOFF_PROPOSED');assert.ok(B.validateHandoff(r.handoff));assert.equal(r.actions.length,1);assert.equal(r.actions[0].type,'bashkateb_handoff_proposal');assert.equal(r.actions[0].payload.automaticPrint,false);assert.equal(r.actions[0].payload.automaticSend,false);assert.equal(r.policy.platformWrite,false);return r;
}
function held(i,code){const r=B.run(i);assert.equal(r.status,'hold');assert.equal(r.actions.length,0);assert.equal(r.handoff,null);if(code)assert.ok(r.findings.some(f=>f.code===code),JSON.stringify(r.findings));return r;}
test('real DTF, fly and ordinary ChatGPT specialist proposals, not execution',()=>{
 const a=plan(dtf(),'dtf');assert.ok(a.specialist.proposals.some(p=>p.type==='dtf_prepare_layout'&&p.payload.widthMm===600&&p.payload.heightMm===1000));
 const b=plan(fly(),'saadoun');assert.equal(b.specialist.proposals[0].type,'fly_stage_print');
 const c=plan(design(),'design');const p=c.specialist.proposals[0];assert.equal(p.type,'dispatch_regular_chatgpt_design');assert.equal(p.payload.destination,'regular_chatgpt_new_chat');
 assert.deepEqual(p.payload.originalAssetIds,['a1']);assert.deepEqual(p.payload.referenceAssetIds,['ref1']);
 assert.equal(c.privateManifest.folderSegments.includes(c.handoff.orderId),true);assert.ok(!JSON.stringify(c.privateManifest).includes('SYNTHETIC SAME DISPLAY NAME'));
});
test('similar names never bind customers; separate same-name orders use separate private folders',()=>{
 const a=design(),b=design();b.context.customerId='customer-demo-b';b.order.customerId='customer-demo-b';b.order.id='SYN-002';
 for(const x of [...b.assets,...b.messages]){x.customerId=b.order.customerId;x.orderId=b.order.id;}
 const x=plan(a,'design'),y=plan(b,'design');assert.notEqual(x.handoff.scopeHash,y.handoff.scopeHash);assert.notEqual(x.privateManifest.folderSegments[2],y.privateManifest.folderSegments[2]);
 const bad=design();bad.assets[0].customerId='customer-demo-b';held(bad,'CROSS_ORDER_OR_INVALID_SOURCE');
});
test('mixed asset group/order/version/hash/source or extra asset cannot handoff',()=>{
 for(const mutate of [i=>i.assets[0].groupId='120000000000002@g.us',i=>i.assets[0].orderId='other',i=>i.assets[0].orderVersion=1,
  i=>i.assets[0].sha256=h('z'),i=>i.assets[0].sourceMessageId='bad',i=>i.assets.pop(),i=>i.assets.push(asset(i.order,'extra','m2',h('c'))),
  i=>i.messages[0].verifiedTransport=false,i=>i.assets[0].reopened=false,i=>i.order.expectedAssetsVerified=false,
  i=>i.order.expectedAssets[0].role='reference',i=>i.messages.push(msg(i.order,'m3'))]){
   const i=design();mutate(i);held(i);
 }
});
test('size and explicit route gates hold unknown; missing DTF command and fly authorization not fabricated',()=>{
 const d=design();delete d.order.requirements.widthCm;held(d,'SPECIALIST_NEEDS_REVIEW');
 const a=dtf();delete a.command;held(a,'SPECIALIST_NEEDS_REVIEW');
 const b=fly();b.scope.groups=[];held(b,'SPECIALIST_NO_ELIGIBLE_PREPARE');
 const c=fly();c.order.requiresDesign=true;held(c,'ROUTE_UNCONFIRMED');
 for(const state of ['HOLD','DESIGNING','READY_PRINT','AWAITING_APPROVAL','IN_PRODUCTION']){const e=design();e.order.status=state;held(e,'ORDER_NEEDS_RECONCILIATION');}
});
test('finished, cancelled and exact verified shop completion suppress duplicates',()=>{
 for(const status of ['PRINTED','جاهز للاستلام','DELIVERED','ARCHIVED','CANCELLED','تم الانتهاء']){
  const i=design();i.order.status=status;const r=B.run(i);assert.equal(r.disposition,'NOOP');assert.equal(r.actions.length,0);
 }
 const i=design();i.order.shopCompleted=true;i.order.verifiedShopReaction=true;assert.equal(B.run(i).disposition,'NOOP');
 const j=design();j.order.shopCompleted=true;held(j,'UNVERIFIED_COMPLETION');
 const r=fly();r.reactions=[{...linked(r.order),messageId:'m1',actorRole:'shop',reaction:'👍',verified:true}];assert.equal(B.run(r).disposition,'NOOP');
 const u=fly();u.reactions=[{...linked(u.order),messageId:'m1',actorRole:'customer',reaction:'👍',verified:true}];plan(u,'saadoun');
 const partial=design();partial.reactions=[{...linked(partial.order),messageId:'m1',actorRole:'shop',reaction:'👍',verified:true}];held(partial,'PARTIAL_COMPLETION');
});
test('dedup exact duplicate metadata, hold conflicting duplicates and isolate failing batch',()=>{
 const i=design(),j=structuredClone(i);j.messages.push({...j.messages[0]});j.assets.push({...j.assets[0]});j.order.expectedAssets.push({...j.order.expectedAssets[0]});
 assert.equal(plan(i,'design').handoff.handoffKey,plan(j,'design').handoff.handoffKey);
 const x=B.planBatch([i,j]);assert.equal(x[0].disposition,'HANDOFF_PROPOSED');assert.equal(x[1].disposition,'NOOP');
 const k=design();k.order.designBrief+=' revised';const conflict=B.planBatch([i,k]);assert.ok(conflict.every(r=>r.status==='hold'&&r.actions.length===0));
 const partial=design();partial.assets.pop();assert.ok(B.planBatch([i,partial]).every(r=>r.status==='hold'&&r.actions.length===0));
 const u=design();u.messages.push({...u.messages[0],text:'different'});const batch=B.planBatch([u,dtf()]);assert.ok(batch.every(r=>r.status==='hold'));
 const other=design();other.order.id='BAD';for(const a of [...other.messages,...other.assets])a.orderId='BAD';other.assets.pop();const mixed=B.planBatch([other,fly()]);assert.equal(mixed[0].status,'hold');assert.equal(mixed[1].disposition,'HANDOFF_PROPOSED');
});
test('verified status and group/peer scope cannot be guessed',()=>{
 for(const mutate of [i=>i.order.verified=false,i=>i.order.source='WhatsApp',i=>i.context.customerVerified=false,i=>i.context.groupVerified=false,i=>i.order.customerId='other']){
  const i=design();mutate(i);held(i,'UNVERIFIED_ORDER_SCOPE');
 }
 const d=design();d.order.state='DELIVERED';held(d,'UNKNOWN_OR_CONFLICTING_STATUS');
 const dm=fly();for(const x of [dm.context,dm.order,...dm.assets,...dm.messages]){delete x.groupId;x.peer='123456789';}
 dm.context.peerVerified=true;held(dm,'SPECIALIST_GROUP_NOT_VERIFIED');
});
function receipt(p,claimId,extra={}){const x=p.handoff;return {...x,claimId,receiptId:'receipt-test',source:'trusted_specialist_handoff_adapter',kind:'HANDOFF_ACCEPTED',verified:true,...extra};}
test('durable private handoff ledger claims once, receipt binds exact target/version, acceptance is not print',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'bashkateb-syn-')),file=path.join(root,'receipts.sqlite');
 try{
  const p=plan(design(),'design');let l=openBashkatebLedger(file,{tenant:context.tenant,privateRoot:root});
  assert.equal(l.claim(p,{claimId:'claim-a'}).claimed,true);
  assert.equal(l.claim(p,{claimId:'claim-b'}).duplicate,true);
  assert.throws(()=>l.acceptReceipt(receipt(p,'claim-a',{target:'dtf'})));
  assert.throws(()=>l.acceptReceipt(receipt(p,'claim-a',{orderVersion:1})));
  assert.throws(()=>l.acceptReceipt(receipt(p,'claim-a',{printed:true})));
  assert.throws(()=>l.acceptReceipt(receipt(p,'claim-b')));
  l.close();l=openBashkatebLedger(file,{tenant:context.tenant,privateRoot:root});
  assert.equal(l.load(p.orderId,p.orderVersion).state,'CLAIMED');
  const r=l.acceptReceipt(receipt(p,'claim-a'));assert.equal(r.handoffOnly,true);assert.equal(r.entry.state,'ACCEPTED');
  assert.equal(l.acceptReceipt(receipt(p,'claim-a')).duplicate,true);assert.throws(()=>l.acceptReceipt(receipt(p,'claim-a',{receiptId:'other'})));
  assert.equal(l.claim(p,{claimId:'claim-c'}).duplicate,true);
  const changed=design();changed.order.designBrief+=' changed';assert.equal(l.claim(plan(changed,'design'),{claimId:'x'}).conflict,true);
  const newer=design();newer.order.version=3;for(const a of [...newer.messages,...newer.assets])a.orderVersion=3;
  assert.equal(l.claim(plan(newer,'design'),{claimId:'v3'}).priorVersionReviewRequired,true);
  l.close();
  const isolated=openBashkatebLedger(file,{tenant:'Tenant002',privateRoot:root});
  assert.equal(isolated.load(p.orderId,p.orderVersion),null);assert.throws(()=>isolated.claim(p,{claimId:'wrong-tenant'}));isolated.close();
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('no claim for HOLD or tampered private manifest; no nonprivate database path',()=>{
 const l=openBashkatebLedger(':memory:',{tenant:context.tenant,synthetic:true});
 const p=plan(design(),'design');p.privateManifest.sourceList[0].sha256=h('f');
 assert.throws(()=>l.claim(p,{claimId:'x'}));
 const missing=design();missing.assets=[];assert.throws(()=>l.claim(B.run(missing),{claimId:'y'}));l.close();
 assert.throws(()=>openBashkatebLedger(':memory:',{tenant:context.tenant}));assert.throws(()=>openBashkatebLedger('public.sqlite',{tenant:context.tenant,privateRoot:os.tmpdir()}));
});
