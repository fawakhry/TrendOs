'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {run}=require('../roles/design.cjs');
const order={id:'SYN-001',product:'مج',category:'sublimation',requiresDesign:true,widthCm:20,heightCm:9,designBrief:'صمم مج بصورة العميل مع قلب أحمر',requiresPhoto:true};
const assets=[{id:'mock-original',role:'original_photo',kind:'image'},{id:'mock-ref',role:'reference',kind:'image'}];
test('dispatch complete brief ONLY to ordinary ChatGPT, preserving source roles and approval gates',()=>{
 const x=run({order,assets});
 assert.equal(x.role,'design');assert.equal(x.status,'ok');assert.equal(x.actions.length,1);
 const a=x.actions[0];assert.equal(a.type,'dispatch_regular_chatgpt_design');assert.equal(a.orderId,order.id);
 assert.deepEqual(a.payload.sizeCm,{widthCm:20,heightCm:9});
 assert.deepEqual(a.payload.originalAssetIds,['mock-original']);assert.deepEqual(a.payload.referenceAssetIds,['mock-ref']);
 assert.equal(a.payload.destination,'regular_chatgpt_new_chat');assert.equal(a.payload.creativeGenerationByAgent,false);
 assert.equal(a.payload.customerSendAuthorized,false);assert.equal(a.payload.printAuthorized,false);assert.equal(a.payload.ownerReviewRequired,true);
 assert.match(a.payload.brief,/ممنوع تغيير الملامح/);assert.match(a.payload.brief,/مش Codex/);
});
test('hold when unknown or unverified sizes',()=>{
 for(const o of [{...order,widthCm:undefined},{...order,sizeVerified:false},{...order,heightCm:0}]){
  const x=run({order:o,assets});assert.equal(x.status,'hold');assert.equal(x.actions.length,0);
 }
});
test('missing original not replaced by reference; unknown asset remains hold',()=>{
 for(const a of [[assets[1]],[...assets,{id:'unknown',kind:'image'}],[{id:'same',role:'original'},{id:'same',role:'reference'}]]){
  const x=run({order,assets:a});assert.equal(x.status,'hold');assert.equal(x.actions.length,0);
 }
});
test('completed shop order blocks dispatch, but customer thumbs-up alone does not',()=>{
 const x=run({order,assets,messages:[{id:'m',direction:'customer',text:'👍',reaction:'👍'}]});assert.equal(x.status,'ok');
 assert.equal(run({order,assets,messages:[{id:'m',direction:'customer',shopCompleted:true}]}).status,'hold');
 assert.equal(run({order:{...order,status:'تم الانتهاء'},assets}).status,'hold');
});
test('ready print skips design and gives preflight only',()=>{
 const x=run({order:{id:'SYN-002',category:'ready_print',widthCm:6,heightCm:9,quantity:3},assets:[assets[0]]});
 assert.equal(x.actions[0].type,'route_print_preflight');assert.equal(x.actions[0].payload.printAuthorized,false);
});
test('laser skips creative design and routes to preflight; vector task remains held',()=>{
 const x=run({order:{id:'SYN-003',category:'laser',widthCm:3,heightCm:1},assets:[assets[0]]});
 assert.equal(x.actions[0].type,'route_laser_preflight');
 assert.equal(run({order:{id:'SYN-003',category:'laser',requiresVector:true}}).status,'hold');
});
test('current proof never auto-sends: stale version or hash held for owner review',()=>{
 for(const approval of [{approved:true,version:1,hash:'different'},{approved:true,version:2,hash:'same'},{approved:true,version:1,hash:'same'}]){
  const x=run({order:{...order,proof:{version:1,hash:'same'},approval},assets});
  assert.equal(x.status,'hold');assert.equal(x.actions[0].type,'review_proof_owner');assert.equal(x.actions[0].payload.customerSendAuthorized,false);
 }
});
test('same version/hash AND owner-reviewed proof can route only to preflight',()=>{
 const x=run({order:{...order,proof:{version:1,hash:'same',ownerReviewed:true},approval:{approved:true,version:1,hash:'same'}},assets});
 assert.equal(x.actions[0].type,'route_print_preflight');assert.equal(x.actions[0].payload.printAuthorized,false);
});
test('new artwork or revision invalidates prior approval and increments proof version',()=>{
 const x=run({order:{...order,proof:{version:3,hash:'old',ownerReviewed:true},approval:{approved:true,version:3,hash:'old'},revisionRequested:true},assets});
 assert.equal(x.actions[0].payload.proofVersion,4);assert.equal(x.actions[0].payload.replacePriorApproval,true);
});
test('other order asset or completed message ignored',()=>{
 const x=run({order,assets:[...assets,{id:'foreign',orderId:'SYN-OTHER',role:'original'}],messages:[{id:'m',shopCompleted:true,orderId:'SYN-OTHER'}]});
 assert.deepEqual(x.actions[0].payload.originalAssetIds,['mock-original']);
});
test('plain non-design inquiry is ignored',()=>{
 const x=run({order:{id:'SYN-4',category:'photo'},messages:[{id:'m',text:'بكام؟',direction:'customer'}]});
 assert.equal(x.status,'ok');assert.equal(x.actions.length,0);
});
test('ambiguous prior proof version holds instead of overwriting',()=>{
 const x=run({order:{...order,proof:{version:'previous'},revisionRequested:true},assets});
 assert.equal(x.status,'hold');assert.equal(x.actions.length,0);
});
