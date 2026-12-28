'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {run}=require('../roles/print.cjs');
const sha='a'.repeat(64),proofSha='b'.repeat(64);
function asset(over={}){
  return {id:'asset-a',role:'print',verified:true,sha256:sha,sizeBytes:1024,widthCm:6,heightCm:9,copies:1,...over};
}
function ready(over={}){
  return {id:'order-17',route:'digitalCouche',status:'READY',day:'2026-12-27',readyPrint:{verified:true,fileIds:['asset-a']},...over};
}
function runReady(orderOver={},assetOver={},opOver={}){
 return run({order:ready(orderOver),assets:[asset(assetOver)],operation:{settings:{marginMm:2,gapMm:1},...opOver}});
}
test('75 exact 6×9 originals produce three 32×48 sheets, 25 per page',()=>{
 const out=runReady({}, {copies:75});
 assert.equal(out.status,'ok');
 assert.equal(out.actions.length,1);
 const a=out.actions[0];assert.equal(a.type,'prepare_print_layout');
 assert.equal(a.payload.tool,'Matbagy Sheets');
 const plan=a.payload.planMm;assert.equal(plan.width,320);assert.equal(plan.height,480);
 assert.deepEqual(plan.pages.map(p=>p.placements.length),[25,25,25]);
 assert.equal(new Set(plan.pages.flatMap(p=>p.placements.map(j=>j.id))).size,75);
 assert.equal(a.payload.placementSources.length,75);
 assert.equal(a.payload.placementSources.every(p=>p.fileId==='asset-a'&&p.sha256===sha),true);
 assert.ok(plan.pages.flatMap(p=>p.placements).every(j=>j.w===60&&j.h===90&&j.x>=2&&j.y>=2&&j.x+j.w<=318&&j.y+j.h<=478));
 assert.equal(a.payload.bucket,'Hold');
 assert.equal(a.payload.requiresAggregateQC,true);
 assert.equal(a.payload.automaticPrint,false);
 assert.deepEqual(a.payload.folderSegments,['27-12-2026','ديجيتال','كوشيه','Hold','order-17']);
});
test('DTF rolls are 60×100 cm chunks and preserve original print dimensions',()=>{
 const out=runReady({route:'dtf'},{widthCm:59,heightCm:90,copies:3});
 assert.equal(out.status,'ok');
 const p=out.actions[0].payload;
 assert.equal(p.planMm.width,600);assert.equal(p.planMm.height,1000);
 assert.deepEqual(p.planMm.pages.map(x=>x.placements.length),[1,1,1]);
 assert.ok(p.planMm.pages.every(x=>x.placements[0].w===590&&x.placements[0].h===900));
 assert.equal(p.outputType,'DTF_60x100cm_segments');
});
test('sticker route defaults to exact A3 physical sheet but requires operator margins',()=>{
 const out=runReady({route:'digitalSticker'});
 assert.equal(out.actions[0].payload.planMm.width,297);
 assert.equal(out.actions[0].payload.planMm.height,420);
 const unsafe=run({order:ready({route:'digitalSticker'}),assets:[asset()]});
 assert.equal(unsafe.status,'hold');assert.equal(unsafe.actions[0].type,'hold_print_candidate');
});
test('oversize images are held without crop or scale',()=>{
 const out=runReady({}, {widthCm:45});
 assert.equal(out.status,'hold');assert.deepEqual(out.actions.map(x=>x.type),['hold_print_candidate']);
 assert.deepEqual(out.actions[0].payload.oversizePlacementIds,['p1']);
});
test('exact latest proof and source digest may stage original file for photo printing',()=>{
 const o=ready({route:'photoPrint',readyPrint:undefined,version:3,proof:{hash:proofSha,printHash:sha,messageId:'proof-msg'},approval:{version:3,proofHash:proofSha,eventId:'reply-msg'}});
 const out=run({order:o,assets:[asset()]});
 assert.equal(out.status,'ok');
 assert.equal(out.actions[0].type,'stage_print_candidate');
 assert.deepEqual(out.actions[0].payload.folderSegments,['27-12-2026','فوتو','طباعة','order-17']);
 assert.equal(out.actions[0].payload.sources[0].sha256,sha);
 assert.equal(out.actions[0].payload.automaticPrint,false);
});
test('stale proof, mismatched digest, revoked approval, missing bytes confirmation all held',()=>{
 const o=ready({route:'photoPrint',readyPrint:undefined,version:3,proof:{hash:proofSha,printHash:sha},approval:{version:3,proofHash:proofSha}});
 for(const [variant,assets] of [
  [{...o,approval:{version:2,proofHash:proofSha}},[asset()]],
  [o,[asset({sha256:'c'.repeat(64)})]],
  [o,[asset({verified:false})]],
  [o,[asset({sizeBytes:0})]],
  [{...o,approval:{...o.approval,revoked:true}},[asset()]]
 ])assert.equal(run({order:variant,assets}).status,'hold');
});
test('fly customer names do not bypass actual file and order verification',()=>{
 const out=run({order:ready({readyPrint:undefined,customer:'عميل تجريبي'}),assets:[asset()]});
 assert.equal(out.status,'hold');assert.equal(out.actions[0].type,'hold_print_candidate');
});
test('shop completion marker suppresses rework; unrelated order markers do not',()=>{
 const done=run({order:ready(),assets:[asset()],messages:[{id:'m1',shopCompleted:true}]});
 assert.equal(done.status,'ok');assert.equal(done.actions.length,0);
 const other=run({order:ready(),assets:[asset()],messages:[{id:'m2',orderId:'other',shopCompleted:true}],operation:{settings:{marginMm:2,gapMm:1}}});
 assert.equal(other.actions[0].type,'prepare_print_layout');
 const clientLike=runReady();assert.equal(clientLike.status,'ok');
 for(const state of ['DONE','XX','تم التسليم','CANCELLED']){
   const r=runReady({status:state});assert.equal(r.actions.length,0);
 }
});
test('ambiguous route, conflicting route/state, invalid order ID or calendar date fail closed',()=>{
 const bad=[
  {id:'../escape'},{day:'2026-02-31'},
  {route:'digital'},{route:'digitalCouche',category:'photoPrint'},
  {state:'HOLD',status:'READY'}
 ];
 for(const o of bad){const res=runReady(o);assert.equal(res.status,'hold');}
});
test('reference cannot become print source and duplicates rejected',()=>{
 assert.equal(runReady({}, {role:'reference'}).status,'hold');
 assert.equal(run({order:ready(),assets:[asset(),asset()],operation:{settings:{marginMm:2,gapMm:1}}}).status,'hold');
});
test('hold does not get promoted by evidence or plain customer reply',()=>{
 const out=run({order:ready({status:'AWAITING_APPROVAL'}),assets:[asset()],messages:[{id:'m',text:'اعتمد'}]});
 assert.equal(out.status,'hold');assert.equal(out.actions[0].type,'hold_print_candidate');
});
test('print & cut requires exact approved paired cut file and calibration; no machine actions',()=>{
 const base=ready({route:'digitalPrintCut'});
 assert.equal(run({order:base,assets:[asset()]}).status,'hold');
 const cut={id:'cut-1',role:'cut',verified:true,sha256:proofSha,sizeBytes:42};
 const order={...base,cutPair:{verified:true,cutFileId:'cut-1',cutSha256:proofSha,printSha256:sha},calibrationVerified:true,registrationMarksVerified:true};
 const out=run({order,assets:[asset(),cut]});
 assert.equal(out.status,'ok');assert.equal(out.actions[0].type,'stage_print_candidate');
 assert.equal(out.actions[0].payload.automaticPrint,false);
 assert.deepEqual(out.actions[0].payload.folderSegments,['27-12-2026','ديجيتال','Print and Cut','Hold','order-17']);
});
test('rollover proposals keep Hold and Ready discriminated; no action for XX',()=>{
 const op={kind:'rollover',fromDay:'2026-12-27',toDay:'2026-12-28'};
 const hold=run({order:ready({folderBucket:'Hold',status:'HOLD'}),operation:op,assets:[asset()]});
 assert.equal(hold.actions[0].type,'propose_daily_rollover');
 assert.deepEqual(hold.actions[0].payload.toFolderSegments,['28-12-2026','ديجيتال','كوشيه','Hold','order-17']);
 const r=run({order:ready({folderBucket:'',currentPrintVerified:true}),operation:op,assets:[asset()]});
 assert.equal(r.actions[0].payload.bucket,'Ready');
 assert.deepEqual(r.actions[0].payload.toFolderSegments,['28-12-2026','ديجيتال','كوشيه','order-17']);
 const done=run({order:ready({folderBucket:'XX'}),operation:op,assets:[asset()]});
 assert.equal(done.actions.length,0);
 const stale=run({order:ready({folderBucket:'',currentPrintVerified:false}),operation:op,assets:[asset()]});
 assert.equal(stale.actions[0].payload.bucket,'Hold');
});
test('machine start, mark done, archive are not print role operations',()=>{
 for(const kind of ['print','send','machine-start','markDone','archive']){
   const out=runReady({}, {}, {kind});
   assert.equal(out.status,'hold');assert.equal(out.actions.length,0);
 }
});
test('invalid quantity cannot pass even individual photo print staging',()=>{
  for(const copies of [0,-1,1.2,1001,'1']){
    const out=runReady({route:'photoPrint'},{copies});
    assert.equal(out.status,'hold');
    assert.notEqual(out.actions[0].type,'stage_print_candidate');
  }
});
