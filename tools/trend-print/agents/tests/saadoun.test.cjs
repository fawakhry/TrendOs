'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {run,createScope,changeScope,lineKey,ROLE}=require('../roles/saadoun.cjs');
const base={tenant:'tenant-demo',accountId:'shop-demo',groupId:'120000000000001@g.us'};
const other={...base,groupId:'120000000000002@g.us'};
const ctx={...base,groupVerified:true,transportVerified:true};
const empty=createScope({tenant:base.tenant,accountId:base.accountId,pendingAliases:[{name:'عميل تجريبي'}]});
const permission={...base,action:'add',ownerAuthorized:true,verifiedIdentity:true,ownerApprovalId:'admin-test-1',approvalVersion:'v1',route:'طباعة على الطاير'};
const scope=changeScope(empty,permission);
const h='a'.repeat(64),h2='b'.repeat(64);
const msg=(id='m1',text='اطبع الملف الجاهز',extra={})=>({...base,id,text,direction:'inbound',type:'document',verifiedTransport:true,orderId:'o1',...extra});
const asset=(assetId='a1',sourceMessageId='m1',hash=h,extra={})=>({...base,id:assetId,sourceMessageId,hash,orderId:'o1',role:'print',validated:true,printReady:true,
 formatVerified:true,physicalSpecVerified:true,format:'pdf',mime:'application/pdf',sizeBytes:100,widthCm:20,heightCm:30,quantity:1,material:'photo',...extra});
const a=asset(),b=asset('a2','m2',h2);
const expected=a=>({assetId:a.id,sourceMessageId:a.sourceMessageId,hash:a.hash,quantity:a.quantity});
const order={...base,id:'o1',bindingVerified:true,customerVerified:true,intent:'ready_print',readyFileProvided:true,
 requirements:{explicit:true,widthCm:20,heightCm:30,quantity:1,material:'photo'},expectedAssets:[expected(a)]};
const one={scope,context:ctx,order,messages:[msg()],assets:[a]};
function receipt(a,extra={}){
 return {...base,orderId:'o1',sourceMessageId:a.sourceMessageId,assetHash:a.hash,destinationHash:a.hash,sizeBytes:a.sizeBytes,
 destinationSizeBytes:a.sizeBytes,destination:'طباعة على الطاير',receiptId:'receipt-'+a.id,verified:true,
 source:'trusted_copy_verifier',reopened:true,physicalSpecVerified:true,widthCm:a.widthCm,heightCm:a.heightCm,
 quantity:a.quantity,material:a.material,lineKey:lineKey(ctx,'o1',a.sourceMessageId,a.hash),...extra};
}
function types(result){return result.actions.map(a=>a.type);}
test('empty exact allowlist rejects names and does not inspect unauthorized bodies',()=>{
 const x={scope:empty,context:{...ctx,displayName:'عميل تجريبي'},get order(){throw Error('must not inspect');}};
 assert.equal(run(x).actions.length,0);
 assert.equal(run({...one,scope:empty}).findings[0].scope,'not_allowlisted');
});
test('owner change requires verified ID and same tenant/account; remove exact ID revokes access',()=>{
 assert.equal(scope.groups.length,1); assert.equal(empty.groups.length,0);
 for(const bad of [{...permission,groupId:'اسم الجروب'},{...permission,verifiedIdentity:false},{...permission,ownerAuthorized:false},{...permission,accountId:'other'},{...permission,route:'XX'}]){
  assert.throws(()=>changeScope(empty,bad));
 }
 assert.throws(()=>changeScope(scope,permission));
 const removed=changeScope(scope,{...permission,action:'remove',approvalVersion:'v2',ownerApprovalId:'admin-test-2'});
 assert.equal(removed.groups.length,0);assert.equal(run({...one,scope:removed}).actions.length,0);
});
test('context transport and account identity must be verified; unrelated groups ignored',()=>{
 assert.equal(run({...one,context:{...ctx,transportVerified:false}}).actions.length,0);
 assert.equal(run({...one,context:{...ctx,...other}}).actions.length,0);
 assert.equal(run({...one,context:{...ctx,accountId:'different'}}).actions.length,0);
 assert.equal(run({...one,order:{...order,groupId:other.groupId}}).status,'hold');
 assert.equal(run({...one,messages:[msg('m1','اطبع',other)]}).status,'hold');
});
test('ready print proposes stage only, no outbound or physical print permission',()=>{
 const result=run(one);assert.equal(result.role,ROLE);assert.equal(result.status,'ok');
 assert.deepEqual(types(result),['fly_stage_print']);
 const p=result.actions[0].payload;assert.equal(p.destination,'طباعة على الطاير');assert.equal(p.items.length,1);
 assert.equal(p.proposalOnly,true);assert.equal(p.neverPrint,true);assert.equal(p.needsTrustedCopyReceipt,true);
 assert.equal(p.items[0].lineKey,lineKey(ctx,'o1','m1',h));
});
test('duplicates exact message, identical file metadata and expected lines dedup; conflicting repeats hold',()=>{
 let x=run({...one,messages:[msg(),msg()],assets:[a,a],order:{...order,expectedAssets:[expected(a),expected(a)]}});
 assert.equal(x.actions[0].payload.items.length,1);
 assert.equal(run({...one,messages:[msg(),msg('m1','غير')] }).status,'hold');
 assert.equal(run({...one,assets:[a,{...a,sizeBytes:120}]}).status,'hold');
 const duplicate=asset('a2','m2',h);
 assert.equal(run({...one,messages:[msg(),msg('m2')],assets:[a,duplicate],
  order:{...order,requirements:{...order.requirements,quantity:2},expectedAssets:[expected(a),expected(duplicate)]}}).status,'hold');
});
test('independent files, quantities and partial receipts preserve exact line association',()=>{
 const two={...one,messages:[msg(),msg('m2')],assets:[a,b],
  order:{...order,requirements:{...order.requirements,quantity:2},expectedAssets:[expected(a),expected(b)]}};
 const staged=run(two);assert.equal(staged.actions[0].payload.items.length,2);
 let partial=run({...two,copyReceipts:[receipt(a)]});assert.deepEqual(types(partial),['fly_stage_print']);
 assert.equal(partial.actions[0].payload.items.length,1);assert.equal(partial.actions[0].payload.items[0].hash,h2);
 const full=run({...two,copyReceipts:[receipt(a),receipt(b)]});
 assert.deepEqual(types(full),['fly_propose_ready_marker','fly_propose_ready_marker']);
 assert.equal(full.actions[1].payload.messageId,'m2');
});
test('verified receipt is required before final shop marker and markers are only ready prep',()=>{
 const staged=run(one);assert.ok(!types(staged).includes('fly_propose_ready_marker'));
 const full=run({...one,copyReceipts:[receipt(a)]});assert.deepEqual(types(full),['fly_propose_ready_marker']);
 const p=full.actions[0].payload;
 assert.equal(p.reaction,'👍');assert.equal(p.actor,'shop');assert.equal(p.messageId,'m1');
 assert.equal(p.readyPreparationOnly,true);assert.equal(p.notPrintedDeliveredPaid,true);
 assert.equal(p.requiresExecutionAuthorization,true);assert.equal(p.proposalOnly,true);
});
test('tampered copy receipts never issue thumbs-up or mark printed',()=>{
 for(const r of [receipt(a,{destinationHash:h2}),receipt(a,{reopened:false}),receipt(a,{quantity:2}),
  receipt(a,{groupId:other.groupId}),receipt(a,{destination:'XX'}),receipt(a,{source:'attempted_download'}),
  receipt(a,{verified:false}),receipt(a,{destinationSizeBytes:0})]){
  const result=run({...one,copyReceipts:[r]});
  assert.equal(result.status,'hold');assert.ok(!types(result).includes('fly_propose_ready_marker'));
 }
});
test('already verified shop completion skips work; customer reaction cannot mark completion',()=>{
 const reaction={...base,orderId:'o1',messageId:'m1',reaction:'👍',verified:true,actorRole:'shop'};
 assert.deepEqual(types(run({...one,reactions:[reaction]})),['fly_completed_noop']);
 assert.deepEqual(types(run({...one,reactions:[{...reaction,actorRole:'customer'}]})),['fly_stage_print']);
 assert.deepEqual(types(run({...one,reactions:[{...reaction,messageId:'different'}]})),['fly_stage_print']);
});
test('reject mismatched file format, zero size, uncontrolled dimensions, reference-only and stale asset',()=>{
 for(const bad of [{...a,format:'zip'},{...a,mime:'image/png'},{...a,sizeBytes:0},{...a,sizeBytes:900*1024*1024},
  {...a,widthCm:21},{...a,heightCm:29},{...a,quantity:2},{...a,material:'other'},{...a,role:'reference'},
  {...a,physicalSpecVerified:false},{...a,printReady:false},{...a,hash:h2}]){
  const result=run({...one,assets:[bad]});assert.equal(result.status,'hold');assert.ok(!types(result).includes('fly_stage_print'));
 }
});
test('new attachments never use old receipt, and incomplete requirements hold',()=>{
 assert.equal(run({...one,messages:[msg(),msg('m2')],assets:[a,b],copyReceipts:[receipt(a)]}).status,'hold');
 assert.equal(run({...one,order:{...order,requirements:{...order.requirements,explicit:false}}}).status,'hold');
 assert.equal(run({...one,order:{...order,bindingVerified:false}}).status,'hold');
 assert.equal(run({...one,order:{...order,requirements:{...order.requirements,quantity:2}}}).status,'hold');
});
test('design, edit, cancel, laser, unresolved media and finances route to owner only',()=>{
 for(const text of ['اعمل تصميم','عدل الاسم','الغي','ليزر','دفعت عربون','شكوى']){
  const x=run({...one,messages:[msg('m1',text)]});assert.equal(x.status,'hold');
  assert.ok(!types(x).includes('fly_stage_print'));assert.ok(!types(x).includes('fly_propose_ready_marker'));
 }
 assert.equal(run({...one,messages:[msg('m1','',{type:'audio'})]}).status,'hold');
});
test('known exact approved price drafts only; unknown unit, option or quote never send',()=>{
 const inquiry={...one,messages:[msg('m1','السعر كام؟',{type:'text'})],assets:[],
  order:{...order,intent:'price',quoteRequest:{priceKey:'demo',quantity:200,unit:'piece',options:'بدون قص'}},
  rules:{prices:{demo:{approved:true,approvalVersion:'p1',price:20,currency:'EGP',unit:'sheet',
    options:'بدون قص',pieceUnit:'piece',piecesPerUnit:70,rounding:'ceil'}}}};
 let result=run(inquiry);assert.deepEqual(types(result),['fly_draft_reply']);
 assert.equal(result.actions[0].payload.amount,60);assert.equal(result.actions[0].payload.requiresSendAuthorization,true);
 assert.equal(run({...inquiry,rules:{}}).status,'hold');
 const answered={...inquiry,messages:[...inquiry.messages,msg('out1','تمام',{direction:'outbound',replyToMessageId:'m1',verifiedShopIdentity:true})]};
 assert.equal(run(answered).actions.length,0);
});
test('status is draft only when verified exact platform record',()=>{
 const inquiry={...one,messages:[msg('m1','الاوردر خلص ولا لسه؟',{type:'text'})],order:{...order,intent:'status'}};
 assert.equal(run(inquiry).status,'hold');
 const result=run({...inquiry,order:{...inquiry.order,statusSource:'TrendOS',statusVerified:true,statusLabel:'جاهز للتجهيز',statusRecordVersion:'s1'}});
 assert.deepEqual(types(result),['fly_draft_reply']);assert.equal(result.actions[0].payload.requiresSendAuthorization,true);
});

test('stable action and line keys; prior unresolved copy claim blocks duplicate retry',()=>{
 const first=run(one),retry=run(one);
 assert.equal(first.actions[0].payload.actionKey,retry.actions[0].payload.actionKey);
 assert.equal(first.actions[0].payload.requiresAtomicLineClaim,true);
 const claim={...base,orderId:'o1',assetHash:h,lineKey:lineKey(ctx,'o1','m1',h),claimId:'claim1',
  source:'trusted_copy_ledger',verified:true,state:'CLAIMED'};
 let result=run({...one,copyClaims:[claim]});
 assert.equal(result.status,'hold');assert.ok(!types(result).includes('fly_stage_print'));
 result=run({...one,copyClaims:[{...claim,state:'RELEASED',safeToRetry:true}]});
 assert.deepEqual(types(result),['fly_stage_print']);
 result=run({...one,copyClaims:[claim],copyReceipts:[receipt(a)]});
 assert.deepEqual(types(result),['fly_propose_ready_marker']);
});