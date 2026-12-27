'use strict';
// دفّاش — explicit command / group-scoped DTF specialty. Proposal-only.
// No message transport, image editing, filesystem writes, RIP or printer commands.
// Reuse the existing TP34 non-rotating shelf planner and Cairo daily folder rule.
const {planDtf,mediaRules,dayFolder,ROUTES}=require('../../bridge/daily-workflow.cjs');
const {createHash}=require('node:crypto');
const ROLE='dtf';
const ID=/^[A-Za-z0-9_-]{1,100}$/;
const MESSAGE=/^[^\s\u0000-\u001f]{1,220}$/;
const GROUP=/^[0-9]{5,30}(?:-[0-9]{1,20})?@g\.us$/;
const SHA=/^[a-f0-9]{64}$/;
const FINISHED=new Set(['DONE','PRINTED','CLOSED','COMPLETED','DELIVERED','ARCHIVED','CANCELLED','CANCELED','XX','تم الانتهاء','تم التسليم','تم الطباعة','ملغي']);
const id=x=>typeof x==='string'&&ID.test(x);
const mid=x=>typeof x==='string'&&MESSAGE.test(x);
const hash=x=>typeof x==='string'&&SHA.test(x);
const integer=x=>Number.isSafeInteger(x)&&x>0;
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const validBytes=x=>integer(x)&&x<=256*1024*1024;
const isScope=(a,b)=>a&&a.tenant===b.tenant&&a.accountId===b.accountId&&a.groupId===b.groupId;
const dimensions=(w,h)=>integer(w)&&integer(h)&&w<=600&&h<=1000;
const px=mm=>Math.round(mm*300/25.4);
const near=(a,b,tol)=>typeof a==='number'&&Number.isFinite(a)&&Math.abs(a-b)<=tol;
function fileVerified(a){
 return a&&mid(a.id)&&mid(a.sourceMessageId)&&hash(a.sha256)&&validBytes(a.sizeBytes)&&
  a.verified===true&&a.reopened===true&&a.formatVerified===true&&a.inspectionSource==='trusted_media_verifier';
}
// Actual decoded pixel counts, tied to independently reopened bytes. Mere .png
// filename, metadata channel, or a white/checkered background is never evidence.
function transparentPng(a,w,h){
 if(!fileVerified(a)||a.format!=='png'||a.mime!=='image/png'||
   !integer(a.pixelWidth)||!integer(a.pixelHeight)||!a.alpha||a.alpha.decoded!==true||
   a.alpha.sha256!==a.sha256||a.alpha.channelPresent!==true||a.alpha.min!==0||
   !integer(a.alpha.max)||a.alpha.max>255||!integer(a.alpha.transparentPixels)||
   !integer(a.alpha.nonTransparentPixels)||a.alpha.transparentPixels+a.alpha.nonTransparentPixels!==a.pixelWidth*a.pixelHeight||
   a.alpha.fakeBackgroundExcluded!==true||
   a.widthMm!==w||a.heightMm!==h||
   !near(a.dpiX,300,.1)||!near(a.dpiY,300,.1)||
   !near(a.pixelWidth,px(w),1)||!near(a.pixelHeight,px(h),1))return false;
 return true;
}
function lineKey(ctx,order,line){
 return digest([ctx.tenant,ctx.accountId,ctx.groupId,order.id,order.version,line.sourceMessageId,line.sourceHash,
  line.widthMm,line.heightMm,line.quantity,line.backgroundRemoval]);
}
function proofMatches(proof,approval,source,derived,order,ctx,key){
 return proof&&approval&&isScope(proof,ctx)&&isScope(approval,ctx)&&proof.orderId===order.id&&approval.orderId===order.id&&
  proof.orderVersion===order.version&&approval.orderVersion===order.version&&proof.lineKey===key&&approval.lineKey===key&&
  (mid(proof.version)||integer(proof.version))&&approval.proofVersion===proof.version&&hash(proof.hash)&&approval.proofHash===proof.hash&&
  proof.originalHash===source.sha256&&proof.outputHash===derived.sha256&&approval.outputHash===derived.sha256&&
  proof.ownerReviewed===true&&approval.customerApproved===true&&approval.revoked!==true&&
  proof.facePreserved===true&&proof.visualQualityPassed===true&&proof.backgroundOnly===true&&
  proof.destination==='regular_chatgpt_new_chat'&&proof.verified===true&&approval.verified===true&&
  proof.source==='trusted_proof_adapter'&&approval.source==='trusted_approval_adapter';
}
function segmentReceipt(r,expected,ctx,order,layoutHash,folder){
 return r&&isScope(r,ctx)&&r.orderId===order.id&&r.orderVersion===order.version&&r.layoutHash===layoutHash&&r.part===expected.part&&
  JSON.stringify(r.folderSegments)===JSON.stringify(folder)&&r.segmentId===expected.segmentId&&
  hash(r.sha256)&&r.destinationHash===r.sha256&&validBytes(r.sizeBytes)&&r.destinationSizeBytes===r.sizeBytes&&
  r.widthMm===600&&r.heightMm===1000&&near(r.dpiX,300,.1)&&near(r.dpiY,300,.1)&&
  near(r.pixelWidth,px(600),1)&&near(r.pixelHeight,px(1000),1)&&r.format==='png'&&r.mime==='image/png'&&
  r.alphaVerified===true&&r.layoutVerified===true&&r.originalAspectPreserved===true&&
  r.noContentClipping===true&&r.visibleQualityPassed===true&&r.ownerReviewed===true&&
  r.verified===true&&r.reopened===true&&r.source==='trusted_dtf_segment_verifier'&&mid(r.receiptId);
}
function run(input={}){
 const out={role:ROLE,status:'ok',findings:[],actions:[],needsOwner:[]};
 const hold=(reason,payload={})=>{out.status='hold';out.needsOwner.push(reason);out.findings.push(reason);if(payload.type)propose(payload.type,payload.data||{});return out;};
 const ctx=input.context,cmd=input.command,order=input.order||{};
 const propose=(type,payload)=>out.actions.push({type,orderId:order.id??null,payload:{...payload,mode:'PROPOSAL_ONLY',
  automaticPrint:false,automaticSend:false,actionKey:digest([ctx?.tenant,ctx?.accountId,ctx?.groupId,order.id,order.version,type,payload])}});
 // Explicit owner command for this exact verified group/order/source; never
 // treat a raw group title or customer text as a command. Out of scope: no scan.
 if(!ctx||!id(ctx.tenant)||!mid(ctx.accountId)||!GROUP.test(ctx.groupId)||ctx.groupVerified!==true||ctx.transportVerified!==true||
  !cmd||!isScope(cmd,ctx)||cmd.ownerAuthorized!==true||cmd.source!=='verified_owner_command'||cmd.intent!=='dtf_prepare'||
  !mid(cmd.commandId)||cmd.orderId!==order.id||cmd.orderVersion!==order.version){
   out.status='hold';out.findings.push('أمر المالك أو المجموعة المحددة غير متحقق');return out;
 }
 if(!id(order.id)||!integer(order.version)||!isScope(order,ctx)||order.bindingVerified!==true||order.route!=='dtf')
  return hold('ربط الأوردر ومسار DTF يحتاج تحقق');
 const state=String(order.state||'').trim().toUpperCase();
 if(FINISHED.has(state)||order.cancelled===true||order.shopCompleted===true&&order.verifiedShopReaction===true){
  out.findings.push('أوردر مغلق أو مكتمل؛ لا إعادة تجهيز');return out;
 }
 if(order.cancelled===true||order.revisionRequested===true||order.newArtworkAfterProof===true||order.approvalRevoked===true)return hold('تعديل أو اعتماد ملغى أو ملف جديد؛ راجع الإصدار قبل تجهيز الطباعة');
 const day=order.day;let folder;
 try{folder=[dayFolder(day),...ROUTES.dtf,order.id];}catch{return hold('تاريخ فولدر DTF غير صالح');}
 const req=order.requirements||{},raw=order.expectedAssets,msgs=input.messages||[],assets=input.assets||[];
 if(req.explicit!==true||!integer(req.quantity)||req.quantity>1000||!Array.isArray(raw)||!raw.length||raw.length>1000||
  !Array.isArray(msgs)||!Array.isArray(assets)||!['READY','PREPARE','APPROVED','HOLD'].includes(state))
  return hold('أكد المقاس والعدد وقائمة الملفات وحالة الطلب');
 const msgById=new Map(),assetById=new Map();
 for(const m of msgs){
  if(!m||!isScope(m,ctx)||m.orderId!==order.id||m.orderVersion!==order.version||!mid(m.id)||m.verifiedTransport!==true)
   return hold('رسالة خارج المجموعة/الأوردر المحدد');
  if(msgById.has(m.id)&&digest(m)!==digest(msgById.get(m.id)))return hold('رسالة مكررة ببيانات متعارضة');
  msgById.set(m.id,m);
 }
 for(const a of assets){
  if(!a||!isScope(a,ctx)||a.orderId!==order.id||a.orderVersion!==order.version||!mid(a.id))return hold('ملف غير مربوط بالمجموعة والأوردر');
  if(assetById.has(a.id)&&digest(a)!==digest(assetById.get(a.id)))return hold('ملف مكرر ببيانات متعارضة');
  assetById.set(a.id,a);
 }
 const reactions=Array.isArray(input.reactions)?input.reactions:[];
 const completed=m=>reactions.some(r=>isScope(r,ctx)&&r.orderId===order.id&&r.orderVersion===order.version&&r.messageId===m.id&&
  r.reaction==='👍'&&r.verified===true&&r.actorRole==='shop')||
  (m.shopCompleted===true&&m.verifiedShopReaction===true&&m.reactionBy==='shop');
 const selected=[],seenSources=new Set(),seenIds=new Set(),seenKeys=new Set();
 for(const e of raw){
  if(!e||!mid(e.assetId)||!mid(e.sourceMessageId)||!hash(e.sourceHash)||!dimensions(e.widthMm,e.heightMm)||
    !integer(e.quantity)||typeof e.backgroundRemoval!=='boolean'||!['print','original'].includes(e.role))
   return hold('أصل أو مقاس أو عدد أو نوع المعالجة غير مؤكد');
  if(e.backgroundRemoval&&e.role!=='original'||!e.backgroundRemoval&&e.role!=='print')return hold('افصل الأصل المطلوب تفريغه عن الملف الجاهز');
  const m=msgById.get(e.sourceMessageId),a=assetById.get(e.assetId);
  if(!m||!['in','inbound','incoming'].includes(m.direction)||!a||!fileVerified(a)||a.sourceMessageId!==e.sourceMessageId||
   a.sha256!==e.sourceHash||a.role!==e.role||!['image/png','image/jpeg','image/tiff'].includes(a.mime))return hold('المرفق المحدد أو بصمته أو دوره غير مطابق');
  const key=lineKey(ctx,order,e);
  if(seenKeys.has(key)){
   if(selected.some(s=>s.lineKey===key&&s.entry.assetId===e.assetId))continue;
   return hold('نفس البند بمعرف ملف آخر؛ راجع التكرار');
  }
  if(seenIds.has(e.assetId)||seenSources.has(e.sourceHash))return hold('نفس الأصل على أكثر من بند؛ اجمع العدد المؤكد ولا تفترض نسخًا جديدة');
  seenIds.add(e.assetId);seenSources.add(e.sourceHash);seenKeys.add(key);
  selected.push({entry:e,source:a,message:m,lineKey:key});
 }
 // Extra artwork not bound to the selected source list is an ambiguity.
 // Reference assets are intentionally ignored, never packed or dispatched as original.
 if([...assetById.values()].some(a=>!['reference','derived_print','print','original'].includes(a.role)||
  ['print','original'].includes(a.role)&&!seenIds.has(a.id)||a.role==='derived_print'&&!selected.some(s=>s.entry.backgroundRemoval&&s.source.id===a.sourceAssetId)))
  return hold('مرفق زائد أو دور غير محدد؛ راجع الأصل والمرجع');
 if(selected.reduce((n,s)=>n+s.entry.quantity,0)!==req.quantity)return hold('إجمالي القطع لا يساوي العدد المؤكد');
 const done=selected.filter(s=>completed(s.message)),active=selected.filter(s=>!completed(s.message));
 if(done.length)out.findings.push({alreadyPrepared:done.map(s=>s.lineKey),notPrintedDeliveredPaid:true});
 if(!active.length)return out;
 // A sheet previously submitted for an order/version must never be regenerated
 // from a subset of its lines; reconcile older partial preparation first.
 if(done.length){const review=input.previousAggregateReview;if(!review||!isScope(review,ctx)||review.orderId!==order.id||review.orderVersion!==order.version||review.source!=='trusted_dtf_layout_ledger'||review.verified!==true||review.safeToPrepareActiveOnly!==true||!Array.isArray(review.completedLineKeys)||JSON.stringify([...done.map(s=>s.lineKey)].sort())!==JSON.stringify([...review.completedLineKeys].sort()))return hold('تم تجهيز بعض البنود؛ راجع إيصال الرص السابق قبل تجميع الباقي');}
 const lines=[],design=[];
 for(const s of active){
  const e=s.entry;let a=s.source;
  if(e.backgroundRemoval){
   const matches=[...assetById.values()].filter(f=>f.role==='derived_print'&&f.sourceAssetId===s.source.id);
   if(matches.length>1)return hold('أكثر من ملف تفريغ للأصل؛ راجع الإصدار');
   if(!matches.length){design.push(s);continue;}
   a=matches[0];
   const proofs=(Array.isArray(input.proofs)?input.proofs:[]).filter(p=>p&&p.lineKey===s.lineKey);
   const approvals=(Array.isArray(input.approvals)?input.approvals:[]).filter(p=>p&&p.lineKey===s.lineKey);
   if(a.originalHash!==s.source.sha256||a.sourceMessageId!==e.sourceMessageId||
    proofs.length!==1||approvals.length!==1||!proofMatches(proofs[0],approvals[0],s.source,a,order,ctx,s.lineKey))
    return hold('التفريغ يحتاج مراجعة المالك واعتماد آخر بروفة مرتبطة بالناتج');
  }
  if(!transparentPng(a,e.widthMm,e.heightMm))return hold('PNG شفاف حقيقي ومقاس ودقة 300 مؤكدون مطلوبون؛ لا اقتصاص أو تمديد');
  lines.push({lineKey:s.lineKey,sourceMessageId:e.sourceMessageId,sourceHash:e.sourceHash,assetId:a.id,sha256:a.sha256,sizeBytes:a.sizeBytes,
   widthMm:e.widthMm,heightMm:e.heightMm,quantity:e.quantity});
 }
 if(design.length){
  const claims=Array.isArray(input.designClaims)?input.designClaims:[];
  if(claims.some(c=>!c||!isScope(c,ctx)||c.orderId!==order.id||c.orderVersion!==order.version||c.source!=='trusted_design_handoff_ledger'||c.verified!==true||!mid(c.claimId)||!design.some(s=>s.lineKey===c.lineKey&&s.source.sha256===c.sourceHash)||c.state!=='RELEASED'||c.safeToRetry!==true))return hold('تفريغ سابق يحتاج تسوية، لا تفتح شات تصميم مكرر');
  // Existing normal ChatGPT design handoff policy; no image generation here.
  for(const s of design)propose('dispatch_regular_chatgpt_design',{
   destination:'regular_chatgpt_new_chat',brief:'فرّغ الخلفية فقط داخل ChatGPT العادي. حافظ على الأصل والملامح تمامًا؛ لا فلاتر أو إعادة رسم أو إضافات. أرجع بروفة منفصلة وPNG بخلفية شفافة فعلية، المقاس المؤكد والدقة 300. لا تقص الوجه ولا تشوه أو تمدد الصورة.',
   product:'DTF',groupId:ctx.groupId,lineKey:s.lineKey,originalAssetIds:[s.source.id],referenceAssetIds:[],sourceHash:s.source.sha256,
   widthMm:s.entry.widthMm,heightMm:s.entry.heightMm,quantity:s.entry.quantity,
   ownerReviewRequired:true,customerApprovalRequired:true,requiresAtomicDesignClaim:true,creativeGenerationByAgent:false,faceChangesAllowed:false
  });
  return hold('التفريغ الإبداعي يحال لشات ChatGPT العادي فقط قبل الرص');
 }
 const cfg=input.mediaSettings;
 if(!cfg||cfg.source!=='verified_owner_media_settings'||cfg.verified!==true||
  cfg.widthMm!==600||cfg.heightMm!==1000||!Number.isSafeInteger(cfg.marginMm)||!Number.isSafeInteger(cfg.gapMm)||cfg.marginMm<0||cfg.gapMm<0)
  return hold('أكد هوامش ومسافة الرص لرول DTF 60×100 سم؛ لا نخمنها');
 if(!['READY','PREPARE','APPROVED'].includes(state))return hold('الأوردر في Hold؛ راجع الحالة قبل التجهيز');
 const spec=mediaRules('dtf');if(spec.sheetMm[0]!==600||spec.sheetMm[1]!==1000)throw Error('TP34 DTF dimensions changed');
 lines.sort((a,b)=>a.lineKey.localeCompare(b.lineKey));
 const items=[],placementSources=[];
 for(const l of lines)for(let i=1;i<=l.quantity;i++){
  const placementId='p'+(items.length+1);
  items.push({id:placementId,w:l.widthMm,h:l.heightMm});
  placementSources.push({placementId,lineKey:l.lineKey,assetId:l.assetId,sha256:l.sha256,copy:i});
 }
 let plan;try{plan=planDtf(items,{margin:cfg.marginMm,gap:cfg.gapMm});}catch{return hold('إعداد الرص غير صالح');}
 if(plan.hold.length||!plan.pages.length)return hold('قطعة خارج مساحة الرول الآمنة؛ لا تصغر أو تقص تلقائيًا');
 const layoutHash=digest([ctx.tenant,ctx.accountId,ctx.groupId,order.id,order.version,day,cfg.marginMm,cfg.gapMm,lines,plan,placementSources]);
 const segments=plan.pages.map(p=>({part:p.part,segmentId:'dtf-'+layoutHash.slice(0,24)+'-'+p.part,placements:p.placements}));
 const prior=Array.isArray(input.layoutClaims)?input.layoutClaims:[];
 const receipts=Array.isArray(input.segmentReceipts)?input.segmentReceipts:[];
 // Reconcile any existing job/version claims including older-layout conflicts;
 // never blindly repeat a previous write from an uncertain receipt state.
 if(prior.some(c=>!c||!isScope(c,ctx)||c.orderId!==order.id||c.orderVersion!==order.version||c.source!=='trusted_dtf_layout_ledger'||
  c.verified!==true||!mid(c.claimId)||c.layoutHash!==layoutHash||
  !['RELEASED','IN_PROGRESS','COMMITTED'].includes(c.state)))return hold('محاولة رص سابقة غير محسومة أو تخطيط مختلف؛ راجع السجل');
 if(receipts.some(r=>!r||r.layoutHash!==layoutHash||!segments.some(s=>s.part===r.part&&segmentReceipt(r,s,ctx,order,layoutHash,folder))))
  return hold('إيصال حفظ غير مطابق؛ راجع قبل التكرار');
 const received=new Map();
 for(const r of receipts){
  if(received.has(r.part)&&digest(received.get(r.part))!==digest(r))return hold('إيصالان متعارضان لنفس الجزء');
  received.set(r.part,r);
 }
 if(received.size===segments.length){
  out.findings.push({prepared:true,segments:segments.length,notPrintedDeliveredPaid:true,layoutHash});
  propose('dtf_ready_receipt',{folderSegments:folder,layoutHash,receiptIds:[...received.values()].map(r=>r.receiptId),
   verifiedPreparedOnly:true,notPrintedDeliveredPaid:true,requiresTrustedDurableCommit:true});
  return out;
 }
 if(received.size||prior.some(c=>c.state!=='RELEASED'||c.safeToRetry!==true))
  return hold('رص سابق جزئي أو غير محسوم؛ تحقق من الأجزاء الموجودة قبل أي إعادة');
 // Nothing is created here. Rendering stage should produce transparent PNGs
 // in an isolated Hold location, visually and dimensionally verify every part,
 // and transactionally copy to the daily DTF folder with trusted receipts.
 propose('dtf_prepare_layout',{folderSegments:[...folder.slice(0,-1),'Hold',order.id],readyFolderSegments:folder,
  outputType:'DTF_60x100cm_segments',format:'png',dpi:300,widthMm:600,heightMm:1000,rollWidthMm:600,
  planMm:plan,placementSources,sources:lines,segments,layoutHash,preserveOriginals:true,preservePhysicalSize:true,
  allowRotate:false,allowCrop:false,allowResize:false,preserveAlpha:true,noMachineCommand:true,
  requiresAtomicLayoutClaim:true,requiresTrustedSegmentReceipts:true,requiresOperatorQC:true});
 return out;
}
module.exports={ROLE,run,lineKey,transparentPng,segmentReceipt};
