'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {run,lineKey,transparentPng}=require('../roles/dtf.cjs');
const h=c=>c.repeat(64),px=mm=>Math.round(mm*300/25.4);
const context={tenant:'Tenant001',accountId:'shop-demo',groupId:'123456789012@g.us',groupVerified:true,transportVerified:true};
const scope={tenant:context.tenant,accountId:context.accountId,groupId:context.groupId};
function asset(id='a1',sourceMessageId='m1',sha256=h('a'),widthMm=300,heightMm=400){
 const pixelWidth=px(widthMm),pixelHeight=px(heightMm);
 return {...scope,orderId:'DTF-1',orderVersion:1,id,sourceMessageId,sha256,sizeBytes:12345,
  role:'print',verified:true,reopened:true,formatVerified:true,inspectionSource:'trusted_media_verifier',
  format:'png',mime:'image/png',widthMm,heightMm,pixelWidth,pixelHeight,dpiX:299.9994,dpiY:300,
  alpha:{decoded:true,sha256,channelPresent:true,min:0,max:255,transparentPixels:100,
   nonTransparentPixels:pixelWidth*pixelHeight-100,fakeBackgroundExcluded:true}};
}
function entry(a,quantity=1,backgroundRemoval=false){return {assetId:a.id,sourceMessageId:a.sourceMessageId,sourceHash:a.sha256,widthMm:a.widthMm,heightMm:a.heightMm,quantity,backgroundRemoval,role:backgroundRemoval?'original':'print'};}
function message(id='m1'){return {...scope,id,orderId:'DTF-1',orderVersion:1,verifiedTransport:true,direction:'in'};}
function input(){
 const a=asset();
 return {context:{...context},command:{...scope,intent:'dtf_prepare',ownerAuthorized:true,source:'verified_owner_command',commandId:'cmd1',orderId:'DTF-1',orderVersion:1},
  order:{...scope,id:'DTF-1',version:1,bindingVerified:true,route:'dtf',state:'READY',day:'2026-12-28',
   requirements:{explicit:true,quantity:3},expectedAssets:[entry(a,3)]},messages:[message()],assets:[a],
  mediaSettings:{verified:true,source:'verified_owner_media_settings',widthMm:600,heightMm:1000,marginMm:5,gapMm:3}};
}
const action=(out,type)=>out.actions.find(a=>a.type===type);
function plan(i=input()){const a=action(run(i),'dtf_prepare_layout');assert.ok(a);return a.payload;}
function held(i){const out=run(i);assert.equal(out.status,'hold');assert.ok(!action(out,'dtf_prepare_layout'));assert.ok(!action(out,'dtf_ready_receipt'));return out;}
function reaction(i,mid='m1',actorRole='shop'){return {...scope,orderId:i.order.id,orderVersion:i.order.version,messageId:mid,reaction:'👍',verified:true,actorRole};}
function receipt(i,p,s){return {...scope,orderId:i.order.id,orderVersion:i.order.version,layoutHash:p.layoutHash,part:s.part,segmentId:s.segmentId,
 folderSegments:p.readyFolderSegments,sha256:h('e'),destinationHash:h('e'),sizeBytes:1234,destinationSizeBytes:1234,widthMm:600,heightMm:1000,
 dpiX:300,dpiY:300,pixelWidth:px(600),pixelHeight:px(1000),format:'png',mime:'image/png',alphaVerified:true,layoutVerified:true,
 originalAspectPreserved:true,noContentClipping:true,visibleQualityPassed:true,ownerReviewed:true,verified:true,reopened:true,
 source:'trusted_dtf_segment_verifier',receiptId:'r'+s.part};}
test('explicit group and owner command plan exact 600 × 1000mm numbered segments',()=>{
 const p=plan();assert.equal(p.widthMm,600);assert.equal(p.heightMm,1000);assert.equal(p.dpi,300);assert.equal(p.planMm.pages.length,2);
 assert.deepEqual(p.readyFolderSegments,['28-12-2026','DTF','DTF-1']);assert.deepEqual(p.folderSegments,['28-12-2026','DTF','Hold','DTF-1']);
 assert.equal(p.placementSources.length,3);assert.equal(new Set(p.placementSources.map(s=>s.placementId)).size,3);
 for(const s of p.segments)for(const v of s.placements){assert.equal(v.w,300);assert.equal(v.h,400);assert.ok(v.x>=5&&v.y>=5&&v.x+v.w<=595&&v.y+v.h<=995);}
 assert.equal(p.allowCrop,false);assert.equal(p.allowResize,false);assert.equal(p.allowRotate,false);
 assert.equal(p.automaticPrint,false);assert.equal(p.automaticSend,false);assert.equal(p.preserveAlpha,true);
});
test('same order produces same layout/segment ids and action key',()=>assert.deepEqual(plan(),plan()));
test('same selected duplicate metadata deduplicates, copy count unchanged',()=>{
 const i=input();i.order.expectedAssets.push({...i.order.expectedAssets[0]});i.assets.push({...i.assets[0]});i.messages.push({...i.messages[0]});
 assert.equal(plan(i).placementSources.length,3);
});
test('group title, raw customer command, wrong group or wrong scope cannot dispatch',()=>{
 for(const apply of [i=>delete i.context.groupVerified,i=>i.command.ownerAuthorized=false,i=>i.command.groupId='123456789999@g.us',
  i=>i.command.source='customer_text',i=>i.command.orderVersion=2,i=>i.context.groupId='same display title',i=>i.command.intent='print']){
   const i=input();apply(i);held(i);
 }
});
test('message or attachment cross-order/group/digest mismatch cannot pack',()=>{
 for(const apply of [i=>i.messages[0].groupId='123456789999@g.us',i=>i.assets[0].orderId='other',i=>i.assets[0].sha256=h('b'),i=>i.assets[0].reopened=false,
  i=>i.messages[0].verifiedTransport=false,i=>i.order.expectedAssets[0].role='reference']){
   const i=input();apply(i);held(i);
 }
});
test('references are not packed; unexpected artwork holds',()=>{
 const i=input();i.assets.push({...asset('ref','m3',h('b')),role:'reference'});assert.equal(plan(i).sources.length,1);
 i.assets.push(asset('extra','m4',h('c')));held(i);
});
test('old shop 👍 suppresses only exact current order message and revision; customer reaction does not',()=>{
 const i=input();i.reactions=[reaction(i)];assert.equal(run(i).actions.length,0);assert.ok(run(i).findings[0].alreadyPrepared);
 const j=input();j.reactions=[reaction(j,'m1','customer')];assert.equal(plan(j).placementSources.length,3);
 const k=input();k.reactions=[{...reaction(k),orderVersion:0}];assert.equal(plan(k).placementSources.length,3);
});
test('done order, even with no reaction, is not prepared',()=>{
 const i=input();i.order.state='PRINTED';assert.equal(run(i).actions.length,0);
 const j=input();j.order.cancelled=true;assert.equal(run(j).actions.length,0);
});
test('partial completed order requires trusted aggregate reconciliation',()=>{
 const i=input(),b=asset('a2','m2',h('b'));i.assets.push(b);i.messages.push(message('m2'));i.order.expectedAssets.push(entry(b));i.order.requirements.quantity=4;i.reactions=[reaction(i)];
 held(i);i.previousAggregateReview={...scope,orderId:'DTF-1',orderVersion:1,source:'trusted_dtf_layout_ledger',verified:true,
 safeToPrepareActiveOnly:true,completedLineKeys:[lineKey(i.context,i.order,i.order.expectedAssets[0])]};
 assert.equal(plan(i).placementSources.length,1);
});
test('missing quantity, dimensions or verified margin/gap holds rather than guessing',()=>{
 for(const apply of [i=>delete i.order.expectedAssets[0].quantity,i=>i.order.requirements.quantity=4,i=>i.order.expectedAssets[0].heightMm=300.1,
  i=>delete i.mediaSettings.marginMm,i=>i.mediaSettings.verified=false,i=>i.mediaSettings.heightMm=900,i=>i.mediaSettings.widthMm=610,i=>i.mediaSettings.marginMm=300]){
   const i=input();apply(i);held(i);
 }
});
test('opaque, fabricated alpha, empty artwork, metadata-only transparency and white/checkerboard hold',()=>{
 for(const apply of [i=>delete i.assets[0].alpha,i=>i.assets[0].alpha.channelPresent=false,i=>i.assets[0].alpha.transparentPixels=0,
  i=>i.assets[0].alpha.nonTransparentPixels=0,i=>i.assets[0].alpha.decoded=false,i=>i.assets[0].alpha.fakeBackgroundExcluded=false,
  i=>i.assets[0].alpha.sha256=h('b'),i=>i.assets[0].mime='image/jpeg']){const i=input();apply(i);held(i);}
});
test('physical mismatch, wrong DPI or image pixel geometry cannot stretch to fit',()=>{
 for(const apply of [i=>i.assets[0].dpiX=72,i=>i.assets[0].widthMm=301,i=>i.assets[0].pixelWidth+=10,i=>i.assets[0].pixelHeight-=10]){
  let i=input();apply(i);held(i);
 }
 const a=asset('a1','m1',h('a'),600,1000),i=input();i.assets=[a];i.order.expectedAssets=[entry(a,3)];held(i); // exceeds usable margins
 assert.equal(transparentPng(a,600,1000),true);
});
test('same source hash tied to a separate message or line needs reviewed quantity',()=>{
 const i=input(),b=asset('a2','m2',h('a'));i.assets.push(b);i.messages.push(message('m2'));i.order.expectedAssets.push(entry(b));i.order.requirements.quantity=4;held(i);
});
function removal(){
 const i=input();i.assets[0].role='original';i.assets[0].format='jpeg';i.assets[0].mime='image/jpeg';delete i.assets[0].alpha;
 i.order.expectedAssets=[entry(i.assets[0],3,true)];return i;
}
test('background removal creates ordinary ChatGPT handoff, never designs or packs in role',()=>{
 const i=removal();i.assets.push({...asset('ref','m2',h('c')),role:'reference'});const out=held(i),d=action(out,'dispatch_regular_chatgpt_design').payload;
 assert.equal(d.destination,'regular_chatgpt_new_chat');assert.equal(d.faceChangesAllowed,false);assert.equal(d.creativeGenerationByAgent,false);
 assert.deepEqual(d.originalAssetIds,['a1']);assert.deepEqual(d.referenceAssetIds,[]);assert.equal(d.requiresAtomicDesignClaim,true);
});
test('unresolved prior design claim cannot produce a duplicate ChatGPT dispatch',()=>{
 const i=removal();i.designClaims=[{...scope,orderId:'DTF-1',orderVersion:1,source:'trusted_design_handoff_ledger',verified:true,
 claimId:'d1',lineKey:lineKey(i.context,i.order,i.order.expectedAssets[0]),sourceHash:h('a'),state:'IN_PROGRESS'}];
 assert.equal(held(i).actions.length,0);
});
function approved(){
 const i=removal(),d={...asset('out','m1',h('b')),role:'derived_print',sourceAssetId:'a1',originalHash:h('a')};i.assets.push(d);
 const lk=lineKey(i.context,i.order,i.order.expectedAssets[0]);i.proofs=[{...scope,orderId:'DTF-1',orderVersion:1,lineKey:lk,version:1,hash:h('c'),
 originalHash:h('a'),outputHash:h('b'),ownerReviewed:true,facePreserved:true,visualQualityPassed:true,backgroundOnly:true,
 destination:'regular_chatgpt_new_chat',verified:true,source:'trusted_proof_adapter'}];
 i.approvals=[{...scope,orderId:'DTF-1',orderVersion:1,lineKey:lk,proofVersion:1,proofHash:h('c'),outputHash:h('b'),
 customerApproved:true,revoked:false,verified:true,source:'trusted_approval_adapter'}];return i;
}
test('approved exact extracted transparent PNG is packed; no original or reference substitute',()=>{
 const p=plan(approved());assert.equal(p.sources[0].assetId,'out');assert.equal(p.sources[0].sourceHash,h('a'));assert.equal(p.sources[0].sha256,h('b'));
});
test('stale/missing proof, revoked approval, face change or extra derived file holds',()=>{
 for(const apply of [i=>delete i.proofs,i=>i.approvals[0].proofVersion=0,i=>i.approvals[0].revoked=true,i=>i.approvals[0].outputHash=h('d'),
  i=>i.proofs[0].facePreserved=false,i=>i.proofs[0].ownerReviewed=false,i=>i.proofs[0].backgroundOnly=false,
  i=>i.assets.push({...i.assets[1],id:'extra'})]) {const i=approved();apply(i);held(i);}
});
test('complete verified per-segment receipts permit Ready preparation only, no repeat',()=>{
 const i=input(),p=plan(i);i.segmentReceipts=p.segments.map(s=>receipt(i,p,s));const out=run(i),a=action(out,'dtf_ready_receipt');
 assert.ok(a);assert.ok(!action(out,'dtf_prepare_layout'));assert.equal(a.payload.verifiedPreparedOnly,true);assert.equal(a.payload.notPrintedDeliveredPaid,true);
});
test('partial, wrong-size, wrong path, stale or conflicting receipts cannot redo or mark Ready',()=>{
 for(const apply of [i=>i.segmentReceipts.pop(),i=>i.segmentReceipts[0].widthMm=610,i=>i.segmentReceipts[0].folderSegments=['wrong'],
  i=>i.segmentReceipts[0].layoutHash=h('f'),i=>i.segmentReceipts[0].ownerReviewed=false,i=>i.segmentReceipts[0].destinationHash=h('f'),
  i=>i.segmentReceipts.push({...i.segmentReceipts[0],receiptId:'other'})]){
  const i=input(),p=plan(i);i.segmentReceipts=p.segments.map(s=>receipt(i,p,s));apply(i);held(i);
 }
});
test('uncertain atomic claim, changed layout or untrusted claim prevents repeat',()=>{
 const i=input(),p=plan(i);i.layoutClaims=[{...scope,orderId:'DTF-1',orderVersion:1,layoutHash:p.layoutHash,source:'trusted_dtf_layout_ledger',verified:true,claimId:'cl1',state:'IN_PROGRESS'}];
 held(i);i.layoutClaims[0].state='RELEASED';i.layoutClaims[0].safeToRetry=true;assert.equal(plan(i).layoutHash,p.layoutHash);
 i.mediaSettings.marginMm=3;held(i);
});
test('preserves only confirmed configuration and rejects invalid day',()=>{const i=input();i.order.day='2026-02-30';held(i);});

test('changed artwork, revoked approval, or pending revision cannot reuse a prior candidate',()=>{for(const k of ['revisionRequested','newArtworkAfterProof','approvalRevoked']){const i=input();i.order[k]=true;held(i);}});
