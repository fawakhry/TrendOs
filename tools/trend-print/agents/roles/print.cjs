'use strict';
// Pure proposal role. It does not read files, create folders, call Matbagy Sheets,
// issue a print command, or infer physical completion. All asset verification
// must come from a trusted adapter (reopen + nonempty + digest), not chat text.
const path = require('node:path');
const fs = require('node:fs');
const {planFaceSafeCrop}=require('./face-safe-crop.cjs');
function getPlanner() {
  // Production location: tools/trend-print/<agents-dir>/roles/print.cjs.
  // Offline workbench location: <repo>/matbagy-agents-v1/roles/print.cjs.
  for (const rel of ['../../bridge/daily-workflow.cjs','../../tools/trend-print/bridge/daily-workflow.cjs']) {
    const abs = path.resolve(__dirname,rel);
    if (fs.existsSync(abs)) return require(abs);
  }
  return null;
}
const planner = getPlanner();
const ID = /^[a-zA-Z0-9_-]{1,100}$/;
const HASH = /^[a-f0-9]{64}$/;
const knownRoutes = Object.freeze({
  photoPrint: ['فوتو','طباعة'], photoBoard:['فوتو','تابلوهات'], photoLaminate:['فوتو','لامينيشن'],
  digitalSticker:['ديجيتال','استيكر'], digitalCouche:['ديجيتال','كوشيه'], digitalPrintCut:['ديجيتال','Print and Cut'],
  sublimationPrint:['سبلميشن','طباعة'], sublimationPress:['سبلميشن','مكبس'], dtf:['DTF'],
});
// Match concrete routes only. A bare category such as "digital" or "sublimation"
// must not be guessed or silently routed to its first machine.
const routeAliases = Object.freeze({
  'فوتو/طباعة':'photoPrint','فوتو/تابلوهات':'photoBoard','فوتو/لامينيشن':'photoLaminate',
  'ديجيتال/استيكر':'digitalSticker','ديجيتال/كوشيه':'digitalCouche','ديجيتال/print and cut':'digitalPrintCut',
  'سبلميشن/طباعة':'sublimationPrint','سبلميشن/مكبس':'sublimationPress',
  'photo print':'photoPrint','photo board':'photoBoard','photo laminate':'photoLaminate',
  'digital sticker':'digitalSticker','digital couche':'digitalCouche','digital print and cut':'digitalPrintCut',
  'sublimation print':'sublimationPrint','sublimation press':'sublimationPress','dtf':'dtf',
  'كوشيه':'digitalCouche','استيكر':'digitalSticker','تابلوهات':'photoBoard','لامينيشن':'photoLaminate'
});
function routeOf(s) {
  if (typeof s!=='string') return null;
  if(Object.hasOwn(knownRoutes,s.trim()))return s.trim();
  return routeAliases[s.trim().toLowerCase()] || null;
}
const skipStates = new Set(['DONE','COMPLETED','PRINTED','DELIVERED','ARCHIVED','CLOSED','CANCELLED','CANCELED','XX',
 'تم الانتهاء','تم التسليم','تم الطباعة','تمت الطباعة','تم الإلغاء','ملغي','أرشيف','ارشيف']);
const holdStates = new Set(['HOLD','WAIT_DETAILS','AWAITING_APPROVAL','REVIEW','WAITING_APPROVAL',
 'انتظار موافقة','في انتظار الموافقة','مراجعة العميل','هولد','قيد المراجعة']);
const readyStates = new Set(['READY','READY_PRINT','READY_FOR_PRINT','READY_TO_PRINT','جاهز للطباعة','معتمد']);
const normState=x=>typeof x==='string'?x.trim().toUpperCase():'';
const safeId=x=>typeof x==='string'&&ID.test(x);
const goodHash=x=>typeof x==='string'&&HASH.test(x);
const fileId=x=>x?.id??x?.fileId;
const mm=x=>typeof x==='number'&&Number.isFinite(x)&&x>0&&Math.abs(x*10-Math.round(x*10))<1e-7?Math.round(x*10):null;
function validAsset(a) {
  const copies=a?.copies??1;
  return Boolean(a&&safeId(fileId(a))&&a.verified===true&&goodHash(a.sha256)&&Number.isSafeInteger(a.sizeBytes)&&a.sizeBytes>0&&mm(a.widthCm)&&mm(a.heightCm)&&Number.isSafeInteger(copies)&&copies>=1&&copies<=1000);
}
function scopeMessages(messages,id) {
  return Array.isArray(messages)?messages.filter(m=>m&&(!m.orderId||m.orderId===id)):[];
}
function hasCompleted(order,messages,id){
  return order.shopCompleted===true || scopeMessages(messages,id).some(m=>m.shopCompleted===true);
}
function initOutcome() {return {role:'print',status:'ok',findings:[],actions:[],needsOwner:[]};}
function action(out,type,orderId,payload) {out.actions.push({type,orderId,payload:{...payload,mode:'PROPOSAL_ONLY',automaticPrint:false}});}
function hold(out,reason,id,folder,operation,extra={}) {
  out.status='hold';out.findings.push(reason);out.needsOwner.push(reason);
  if(id&&folder)action(out,'hold_print_candidate',id,{folderSegments:[...folder,'Hold',id],reason,...extra,operation});
  return out;
}
function verifiedSources(order,assets) {
  if(!Array.isArray(assets))return {error:'مصادر ملف الطباعة ناقصة'};
  const byId=new Map();
  for(const a of assets){
    // Duplicate IDs must not select an arbitrary artifact.
    const id=fileId(a);
    if(!safeId(id)||byId.has(id))return {error:'معرف ملف غير صالح أو مكرر'};
    byId.set(id,a);
  }
  const selected=[];
  // Existing TP34 lifecycle schema: approval was linked to exact approved proof;
  // the released print file still needs independent byte/hash verification.
  if(order.approval || order.proof){
    const a=order.approval,p=order.proof;
    if(!p||!a||!Number.isSafeInteger(order.version)||order.version<1||a.version!==order.version||
        !goodHash(p.hash)||a.proofHash!==p.hash||!goodHash(p.printHash)||
        p.qualityPassed===false||a.revoked===true||!readyStates.has(normState(order.state??order.status)))
      return {error:'آخر بروفة أو الاعتماد الحالي غير مطابق'};
    const matches=assets.filter(f=>['print','ready_print','print_file'].includes(f.role)&&f.sha256===p.printHash);
    if(matches.length!==1||!validAsset(matches[0]))return {error:'ملف الطباعة النهائي لا يطابق البصمة المعتمدة أو لم يتم التحقق منه'};
    selected.push(matches[0]);
    return {kind:'approved_proof',sourceVersion:order.version,sources:selected,proofHash:p.hash};
  }
  // Bypass only for an explicitly verified *ready-to-print* order. A customer's
  // name (even a fly-print customer) alone does not establish that fact.
  const r=order.readyPrint;
  if(r?.verified!==true||!readyStates.has(normState(order.state??order.status))||
     !Array.isArray(r.fileIds)||r.fileIds.length===0||r.fileIds.length>1000||
     new Set(r.fileIds).size!==r.fileIds.length)
     return {error:'الطلب ليس بروف معتمدًا أو ملفات طباعة مؤكدة'};
  for(const id of r.fileIds){
    const f=byId.get(id);
    if(!validAsset(f)||!['print','ready_print','print_file'].includes(f.role))
      return {error:'ملف طباعة جاهز غير متحقق منه أو مقاسه غير مؤكد'};
    selected.push(f);
  }
  return {kind:'verified_ready_print',sources:selected};
}
function sourceMeta(s){return {id:fileId(s),sha256:s.sha256,sizeBytes:s.sizeBytes,widthCm:s.widthCm,heightCm:s.heightCm,copies:s.copies??1};}
function fitPolicyFor(route,evidence,rules,operation){
  const policy=[rules?.print?.imageFitPolicy,operation.imageFitPolicy].filter(x=>x!==undefined);
  if(!policy.length)return {none:true};
  if(policy.some(p=>p!=='face_safe_fill'))return {error:'سياسة ملء الصور غير مؤكدة أو متعارضة'};
  if(evidence.kind==='approved_proof')return {error:'البروفة المعتمدة ملف ثابت؛ لا قص جديد دون اعتماد نسخة جديدة'};
  if(!['digitalCouche','photoPrint','photoBoard','photoLaminate'].includes(route))
    return {error:'سياسة ملء الصور لا تطبق على هذا القسم تلقائيًا'};
  const fallback=[rules?.print?.faceSafeFallback,operation.faceSafeFallback].filter(x=>x!==undefined);
  const margin=[rules?.print?.faceMarginFraction,operation.faceMarginFraction].filter(x=>x!==undefined);
  if(new Set(fallback).size>1||new Set(margin).size>1)return {error:'تعارض قواعد الحماية أو الخلفية؛ يلزم مراجعة'};
  const plans=[],review=[];
  for(const s of evidence.sources){
    const fit=planFaceSafeCrop(s,{fallback:fallback[0]??'hold',marginFraction:margin[0]??0.1});
    if(fit.status==='hold')review.push({fileId:fileId(s),reason:fit.reason});
    else plans.push({fileId:fileId(s),...fit});
  }
  if(review.length)return {error:'تعذر ملء المقاس مع حماية الوجه أو بيانات المراجعة ناقصة',review};
  return {policy:'face_safe_fill',plans,noFaceCrop:true,requiresRendererAndVisualQC:true};
}
function planFor(route,sources,rules,operation){
  if(!planner)return {error:'محرك تخطيط TP34 غير متاح؛ لا يتم إنشاء تخطيط بديل'};
  const specs=planner.mediaRules(route);
  if(!specs.sheetMm)return {none:true};
  const cfg=operation.settings??rules?.print?.mediaSettings?.[route]??rules?.mediaSettings?.[route];
  if(!cfg||!Number.isSafeInteger(cfg.marginMm)||!Number.isSafeInteger(cfg.gapMm)||cfg.marginMm<0||cfg.gapMm<0)
    return {error:'أكد هامش الورقة والمسافة بين القطع للمكنة'};
  const items=[],meta=[];
  for(const s of sources){
    const count=s.copies??1;
    if(!Number.isSafeInteger(count)||count<1||count>1000||items.length+count>1000)
      return {error:'عدد النسخ غير صالح أو كبير ويحتاج مراجعة'};
    for(let i=0;i<count;i++){
      // Placement IDs are distinct even when repeating the same source image.
      // The file ID and hash survive separately, exactly as received.
      const placementId='p'+(items.length+1);
      items.push({id:placementId,w:mm(s.widthCm),h:mm(s.heightCm)});
      meta.push({placementId,fileId:fileId(s),sha256:s.sha256,copy:i+1});
    }
  }
  try{
    const [width,height]=specs.sheetMm;
    const settings={width,height,margin:cfg.marginMm,gap:cfg.gapMm};
    const plan=route==='dtf'?planner.planDtf(items,settings):planner.planSheets(items,settings);
    if(plan.hold.length||!plan.pages.length)return {error:'قطعة خارج المساحة الآمنة؛ لا يتم تصغيرها تلقائيًا',oversizePlacementIds:plan.hold};
    return {plan,placements:meta};
  }catch{return {error:'مواصفات الورق أو الهوامش غير صالحة'};}
}
function run(input={}){
  const out=initOutcome();
  const order=input.order||{},operation=input.operation||{},rules=input.rules||{},messages=input.messages;
  const id=order.id??order.orderId;
  if(!safeId(id))return hold(out,'رقم الطلب غير موثوق',null,null);
  const state=normState(order.state??order.status);
  if((order.state!==undefined&&order.status!==undefined)&&normState(order.state)!==normState(order.status))
    return hold(out,'تعارض حالة الطلب الحالية',id,null);
  // Order-level completion from the shop's own marked message means don't
  // duplicate preparation, but this role never claims paid or delivered.
  if(skipStates.has(state)||hasCompleted(order,messages,id)){
    out.findings.push('الطلب منتهٍ أو ملغي أو معلّم من المحل؛ لا إعادة للتجهيز ولا استنتاج للتسليم أو الدفع');
    return out;
  }
  if(!planner)return hold(out,'محرك TP34 غير متاح',id,null);
  const explicitRoute=routeOf(order.route),categoryRoute=routeOf(order.category);
  if(order.route&&!explicitRoute||explicitRoute&&categoryRoute&&explicitRoute!==categoryRoute)
    return hold(out,'مسار الطباعة متعارض أو غير مؤكد',id,null);
  const route=explicitRoute||categoryRoute;
  if(!route)return hold(out,'قسم الطباعة يحتاج تحديدًا قبل الرص',id,null);
  const day=operation.kind==='rollover'?operation.toDay:(order.day??operation.day??input.day??planner.cairoDay());
  let folder;
  try{folder=[planner.dayFolder(day),...planner.ROUTES[route]];}catch{return hold(out,'تاريخ فولدر الشغل أو القسم غير صالح',id,null);}
  const op=operation.kind??'prepare';
  if(!['prepare','rollover'].includes(op))return hold(out,'هذه المهمة لا تسمح بالتشغيل الفعلي أو التأكيد المادي',id,null);
  if(op==='rollover'){
    try{
      const from=planner.dayFolder(operation.fromDay);
      if(operation.toDay<=operation.fromDay)throw Error('forward date required');
      const existing=order.folderBucket;
      if(existing==='XX'||existing==='تم الانتهاء'){
        out.findings.push('الموجود في تم الانتهاء يبقى في يومه؛ لم يُقترح ترحيله');return out;
      }
      if(!['','Ready','Hold'].includes(existing))return hold(out,'مكان الطلب الحالي غير موثوق',id,null);
      const evidence=verifiedSources(order,input.assets);
      // Ready must not be carried based only on a stale status label.
      const keepReady=existing!=='Hold'&&!evidence.error&&order.currentPrintVerified===true;
      const destBucket=keepReady?'Ready':'Hold';
      if(!keepReady){out.status='hold';out.needsOwner.push('راجع اعتماد وملف الطلب قبل تحويل Hold إلى جاهز');}
      action(out,'propose_daily_rollover',id,{
        route,fromFolderSegments:[from,...planner.ROUTES[route],...(existing==='Hold'?['Hold']:[]),id],
        toFolderSegments:[...folder,...(destBucket==='Hold'?['Hold']:[]),id],bucket:destBucket,collisionPolicy:'stop_and_review'
      });
      out.findings.push('ترحيل مقترح دون نقل الملفات؛ تم الانتهاء خارج الترحيل');
      return out;
    }catch{return hold(out,'تواريخ الترحيل غير صالحة',id,null);}
  }
  if(holdStates.has(state))return hold(out,'الطلب في مراجعة/انتظار اعتماد، ليس جاهزًا للطباعة',id,folder,op);
  const evidence=verifiedSources(order,input.assets);
  if(evidence.error)return hold(out,evidence.error,id,folder,op);
  const imageFit=fitPolicyFor(route,evidence,rules,operation);
  if(imageFit.error)return hold(out,imageFit.error,id,folder,op,{faceReview:imageFit.review||[]});
  if(route==='digitalPrintCut'){
    // Print and Cut requires the actual approved cut/print pair and current
    // calibration. This pure agent does not create or verify QR/camera marks.
    const pair=order.cutPair;
    if(evidence.sources.length!==1||pair?.verified!==true||!goodHash(pair.cutSha256)||pair.printSha256!==evidence.sources[0]?.sha256||
       order.calibrationVerified!==true||order.registrationMarksVerified!==true)
      return hold(out,'أكد زوج ملف القص والطباعة وعلامات التسجيل ومعايرة Skycut',id,folder,op);
    const cut=(input.assets||[]).find(a=>fileId(a)===pair.cutFileId&&a.role==='cut'&&a.verified===true&&a.sha256===pair.cutSha256&&Number.isSafeInteger(a.sizeBytes)&&a.sizeBytes>0);
    if(!cut)return hold(out,'ملف القص ليس الملف المتحقق منه',id,folder,op);
    action(out,'stage_print_candidate',id,{route,folderSegments:[...folder,'Hold',id],sourceKind:evidence.kind,
      sources:evidence.sources.map(sourceMeta),cutFile:{id:fileId(cut),sha256:cut.sha256},requiresOperatorQC:true});
    out.findings.push('زوج الطباعة والقص مقترح للمراجعة فقط؛ لا أمر ماكينة');
    return out;
  }
  const layout=planFor(route,evidence.sources,rules,operation);
  if(layout.error)return hold(out,layout.error,id,folder,op,{oversizePlacementIds:layout.oversizePlacementIds||[]});
  if(layout.none){
    if(!imageFit.none){
      action(out,'prepare_print_layout',id,{
        route,folderSegments:[...folder,'Hold',id],bucket:'Hold',sourceKind:evidence.kind,
        tool:'Matbagy Sheets',outputType:'individual_print',sources:evidence.sources.map(sourceMeta),imageFit,
        preserveOriginals:true,preservePhysicalSize:true,allowRotate:false,
        requiresAggregateQC:true,requiresOperatorQC:true,requiresMachineCommand:false
      });
      out.findings.push('ملء صور فردية مقترح؛ الملف المشتق يبقى Hold لحين تحقق العرض والطباعة');
      return out;
    }
    action(out,'stage_print_candidate',id,{route,folderSegments:[...folder,id],bucket:'Ready',
      sourceKind:evidence.kind,proofVersion:evidence.sourceVersion??null,proofHash:evidence.proofHash??null,
      sources:evidence.sources.map(sourceMeta),requiresOperatorQC:true});
    out.findings.push('ملف أصلي متحقق منه ومقترح للتجهيز؛ الطباعة بيد المشغل');
    return out;
  }
  // Aggregate output must still be produced and physically/visually verified.
  // Do not claim the final sheet is approved from approval of individual tiles.
  action(out,'prepare_print_layout',id,{
    route,folderSegments:[...folder,'Hold',id],bucket:'Hold',sourceKind:evidence.kind,
    proofVersion:evidence.sourceVersion??null,proofHash:evidence.proofHash??null,
    tool:'Matbagy Sheets',outputType:route==='dtf'?'DTF_60x100cm_segments':'sheet',
    sources:evidence.sources.map(sourceMeta),planMm:layout.plan,placementSources:layout.placements,
    ...(!imageFit.none?{imageFit}:{}),
    preserveOriginals:true,preservePhysicalSize:true,allowRotate:false,
    requiresAggregateQC:true,requiresOperatorQC:true,requiresMachineCommand:false
  });
  out.findings.push('تخطيط مقترح في Matbagy Sheets: '+layout.plan.pages.length+' شيت/جزء؛ الملف النهائي لم يتم إنشاؤه أو اعتماده');
  return out;
}
module.exports={run};

