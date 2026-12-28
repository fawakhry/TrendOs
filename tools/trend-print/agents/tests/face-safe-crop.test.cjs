'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {planFaceSafeCrop}=require('../roles/face-safe-crop.cjs');
const {run}=require('../roles/print.cjs');
const sha='a'.repeat(64),proofSha='b'.repeat(64);
const geom=(over={})=>({verified:true,sourceSha256:sha,orientationApplied:true,allFacesReviewed:true,widthPx:1600,heightPx:1000,
  faces:[{x:100,y:100,width:200,height:300}],...over});
const asset=(over={})=>({id:'asset-a',role:'print',verified:true,sha256:sha,sizeBytes:1024,widthCm:6,heightCm:9,copies:1,
  cropGeometry:geom(),...over});
const ready=(over={})=>({id:'order-17',route:'digitalCouche',status:'READY',day:'2026-12-27',readyPrint:{verified:true,fileIds:['asset-a']},...over});
const runFit=(order=ready(),assets=[asset()],op={})=>run({order,assets,rules:{print:{imageFitPolicy:'face_safe_fill'}},
 operation:{settings:{marginMm:2,gapMm:1},...op}});
function approx(a,b){assert.ok(Math.abs(a-b)<1e-7,a+' != '+b);}
function coversProtected(input,plan,pad=.1){
 const g=input.cropGeometry,c=plan.cropSourcePx;
 for(const f of g.faces){
  const X=Math.max(0,f.x-pad*f.width),Y=Math.max(0,f.y-pad*f.height);
  const R=Math.min(g.widthPx,f.x+(1+pad)*f.width),B=Math.min(g.heightPx,f.y+(1+pad)*f.height);
  assert.ok(c.x<=X+1e-7&&c.y<=Y+1e-7&&c.x+c.width>=R-1e-7&&c.y+c.height>=B-1e-7);
 }
 assert.ok(c.x>=-1e-7&&c.y>=-1e-7&&c.x+c.width<=g.widthPx+1e-7&&c.y+c.height<=g.heightPx+1e-7);
}
test('off-center face moves cover crop to nearest legal position with margin',()=>{
 const a=asset(),p=planFaceSafeCrop(a);
 assert.equal(p.status,'ok');assert.equal(p.mode,'face_safe_cover');
 approx(p.cropSourcePx.x,80);approx(p.cropSourcePx.y,0);
 approx(p.cropSourcePx.width/p.cropSourcePx.height,6/9);
 coversProtected(a,p);
 assert.equal(p.sourceSha256,sha);assert.deepEqual(p.targetCm,{width:6,height:9});
 assert.equal(p.noGenerativeEdits,true);assert.equal(p.preserveOriginal,true);
});
test('portrait source, top face and landscape slot still preserve face',()=>{
 const a=asset({widthCm:9,heightCm:6,cropGeometry:geom({widthPx:1000,heightPx:1600,faces:[{x:200,y:0,width:300,height:120}]})});
 const p=planFaceSafeCrop(a);assert.equal(p.status,'ok');approx(p.cropSourcePx.y,0);
 approx(p.cropSourcePx.width/p.cropSourcePx.height,1.5);coversProtected(a,p);
});
test('safe centered crop remains centered for multiple faces',()=>{
 const a=asset({cropGeometry:geom({faces:[{x:650,y:100,width:90,height:120},{x:830,y:300,width:150,height:160}]})});
 const p=planFaceSafeCrop(a);assert.equal(p.status,'ok');approx(p.cropSourcePx.x,(1600-1000*6/9)/2);coversProtected(a,p);
});
test('all protected face extents are enforced, impossible cover does not compromise margin',()=>{
 const a=asset({cropGeometry:geom({faces:[{x:40,y:100,width:180,height:210},{x:1360,y:100,width:180,height:210}]})});
 assert.equal(planFaceSafeCrop(a).reason,'FACE_SAFE_COVER_IMPOSSIBLE');
 const p=planFaceSafeCrop(a,{fallback:'source_blur'});
 assert.equal(p.mode,'intact_foreground_source_blur');assert.equal(p.foregroundIntact,true);
 assert.deepEqual(p.cropSourcePx,{x:0,y:0,width:1600,height:1000});
 approx(p.foregroundTargetCm.width/p.foregroundTargetCm.height,1600/1000);
 approx(p.foregroundTargetCm.width,6);assert.ok(p.foregroundTargetCm.height<=9&&p.foregroundTargetCm.y>=0);
 assert.equal(p.background.nonwhiteRequired,true);assert.equal(p.background.sourceSha256,sha);
 assert.equal(p.background.noNewContent,true);assert.equal(p.background.requiresRendererAndVisualVerification,true);
 coversProtected(a,p);
});
test('no detections alone, missing source geometry, stale digest, unknown orientation: Hold even with source blur',()=>{
 for(const a of [
   asset({cropGeometry:geom({faces:[]})}),asset({cropGeometry:undefined}),asset({cropGeometry:geom({verified:false})}),
   asset({cropGeometry:geom({sourceSha256:'c'.repeat(64)})}),asset({cropGeometry:geom({allFacesReviewed:false})}),
   asset({cropGeometry:geom({orientationApplied:false})}),asset({cropGeometry:geom({faces:[{x:1599,y:10,width:3,height:2}]})})
 ])assert.equal(planFaceSafeCrop(a,{fallback:'source_blur'}).status,'hold');
});
test('explicit human-confirmed no-face and safe subject edges permit center crop; ambiguous edges Hold',()=>{
 const noface={faces:[],noFacesConfirmed:true,reviewedByHuman:true,criticalSubjectEdgesClear:true};
 const a=asset({cropGeometry:geom(noface)}),p=planFaceSafeCrop(a);
 assert.equal(p.mode,'face_safe_cover');approx(p.cropSourcePx.x,(1600-1000*6/9)/2);
 for(const flag of ['noFacesConfirmed','reviewedByHuman','criticalSubjectEdgesClear'])
  assert.equal(planFaceSafeCrop(asset({cropGeometry:geom({...noface,[flag]:false})})).status,'hold');
});
test('invalid target dimensions, bounds, margins, policy fail closed',()=>{
 for(const a of [asset({widthCm:0}),asset({heightCm:Infinity}),asset({cropGeometry:geom({widthPx:1.5})}),
 asset({cropGeometry:geom({faces:[{x:1,y:1,width:0,height:4}]})})])
  assert.equal(planFaceSafeCrop(a).status,'hold');
 for(const options of [{marginFraction:0},{marginFraction:NaN},{marginFraction:.6},{fallback:'invent'}])
  assert.equal(planFaceSafeCrop(asset(),options).status,'hold');
});
test('many synthetic edge/ration pairs either fully contain every protected face or hold',()=>{
 for(let i=0;i<150;i++){
   const W=300+(i*17)%900,H=300+(i*29)%800;
   const a=asset({widthCm:4+i%8,heightCm:4+(i*3)%10,cropGeometry:geom({
    widthPx:W,heightPx:H,
    faces:[{x:(i*23)%(W-100),y:(i*19)%(H-100),width:90,height:80},
           {x:(i*41)%(W-100),y:(i*31)%(H-100),width:90,height:80}]
   })});
   const p=planFaceSafeCrop(a);
   if(p.status==='ok'){coversProtected(a,p);approx(p.cropSourcePx.width/p.cropSourcePx.height,a.widthCm/a.heightCm)}
   else assert.equal(p.reason,'FACE_SAFE_COVER_IMPOSSIBLE');
 }
});
test('real print role entrypoint preserves three sheets and attaches one source-fit plan per original',()=>{
 const out=runFit(ready(),[asset({copies:75})]);
 assert.equal(out.status,'ok');assert.equal(out.actions[0].type,'prepare_print_layout');
 const p=out.actions[0].payload;
 assert.deepEqual(p.planMm.pages.map(x=>x.placements.length),[25,25,25]);
 assert.equal(p.imageFit.policy,'face_safe_fill');assert.equal(p.imageFit.plans.length,1);
 assert.equal(p.imageFit.plans[0].mode,'face_safe_cover');
 assert.equal(p.imageFit.plans[0].fileId,'asset-a');assert.equal(p.imageFit.plans[0].sourceSha256,sha);
 assert.equal(p.bucket,'Hold');assert.equal(p.requiresAggregateQC,true);
 assert.equal(p.automaticPrint,false);assert.equal(p.requiresMachineCommand,false);
});
test('one missing geometry keeps entire batch in Hold rather than partial unauthorized layout',()=>{
 const b=asset({id:'asset-b',cropGeometry:undefined});
 const out=runFit(ready({readyPrint:{verified:true,fileIds:['asset-a','asset-b']}}),[asset(),b]);
 assert.equal(out.status,'hold');assert.deepEqual(out.actions.map(x=>x.type),['hold_print_candidate']);
 assert.deepEqual(out.actions[0].payload.faceReview,[{fileId:'asset-b',reason:'UNVERIFIED_FACE_GEOMETRY'}]);
});
test('individual photo preparation never marks derivative ready before renderer/QC',()=>{
 const out=runFit(ready({route:'photoPrint'}));
 assert.equal(out.status,'ok');assert.equal(out.actions[0].type,'prepare_print_layout');
 const p=out.actions[0].payload;
 assert.equal(p.outputType,'individual_print');assert.equal(p.bucket,'Hold');
 assert.equal(p.imageFit.plans[0].mode,'face_safe_cover');assert.equal(p.automaticPrint,false);
 assert.equal(p.requiresAggregateQC,true);
});
test('approved proof, unsupported DTF/cut path or conflicting policy cannot silently re-crop',()=>{
 const approved=ready({route:'photoPrint',version:2,proof:{hash:proofSha,printHash:sha},
  approval:{version:2,proofHash:proofSha},readyPrint:undefined});
 for(const order of [approved,ready({route:'dtf'}),ready({route:'digitalPrintCut'})]){
   const out=runFit(order);assert.equal(out.status,'hold');assert.equal(out.actions[0].type,'hold_print_candidate');
 }
 assert.equal(runFit(ready(),[asset()],{imageFitPolicy:'stretch'}).status,'hold');
});
test('policy fallback opt-in applies through print role and remains Hold for generated-sheet QC',()=>{
 const wide=asset({cropGeometry:geom({faces:[{x:10,y:100,width:180,height:180},{x:1400,y:100,width:180,height:180}]})});
 const hold=runFit(ready(),[wide]);assert.equal(hold.status,'hold');
 const out=runFit(ready(),[wide],{faceSafeFallback:'source_blur'});
 assert.equal(out.status,'ok');assert.equal(out.actions[0].payload.imageFit.plans[0].mode,'intact_foreground_source_blur');
 assert.equal(out.actions[0].payload.bucket,'Hold');
});
