'use strict';
// سعدون الطاير: isolated, proposal-only group intake. No transport, UI,
// filesystem, printer, group membership changes, or outbound communication.
const {normalize,verifiedQuote}=require('./whatsapp.cjs');
const {createHash}=require('node:crypto');
const ROLE='saadoun';
const GROUP=/^[0-9]{5,30}(?:-[0-9]{1,20})?@g\.us$/;
const SHA=/^[a-f0-9]{64}$/;
const ID=/^[^\s\u0000-\u001f]{1,220}$/;
const ROUTES=Object.freeze(['طباعة على الطاير','طباعة']);
const MIME=Object.freeze({jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',pdf:'application/pdf',tif:'image/tiff',tiff:'image/tiff'});
const positive=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const integer=x=>Number.isSafeInteger(x)&&x>0;
const id=x=>typeof x==='string'&&ID.test(x);
const hash=x=>typeof x==='string'&&SHA.test(x);
const copy=x=>JSON.parse(JSON.stringify(x));
const key=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
// Only an explicitly approved owner change creates or removes an active entry;
// the verified transport ID must come from the actual group, not a title/search.
function createScope({tenant=null,accountId=null,pendingAliases=[]}={}){
 return {schemaVersion:1,tenant,accountId,groups:[],pendingAliases:copy(Array.isArray(pendingAliases)?pendingAliases:[])};
}
function validScope(s){
 if(!s||s.schemaVersion!==1||!id(s.tenant)||!id(s.accountId)||!Array.isArray(s.groups))return false;
 const seen=new Set();
 for(const g of s.groups){
  if(!g||!GROUP.test(g.groupId)||seen.has(g.groupId)||g.enabled!==true||
    g.verifiedIdentity!==true||!id(g.approvalVersion)||!id(g.ownerApprovalId)||
    g.tenant!==s.tenant||g.accountId!==s.accountId||!ROUTES.includes(g.route)) return false;
  seen.add(g.groupId);
 }
 return true;
}
function changeScope(scope,change){
 if(!validScope(scope))throw Error('verified tenant and account scope required');
 if(!change||!['add','remove'].includes(change.action)||change.ownerAuthorized!==true||
   !id(change.ownerApprovalId)||!id(change.approvalVersion)||!GROUP.test(change.groupId)||
   change.tenant!==scope.tenant||change.accountId!==scope.accountId)throw Error('verified owner scope change required');
 const next=copy(scope),at=next.groups.findIndex(g=>g.groupId===change.groupId);
 if(change.action==='remove'){
  if(at<0)throw Error('exact group ID not allowlisted');
  next.groups.splice(at,1);return next;
 }
 if(change.verifiedIdentity!==true||!ROUTES.includes(change.route))throw Error('verified destination required');
 if(at>=0)throw Error('exact group already exists; remove or explicitly review change');
 next.groups.push({groupId:change.groupId,tenant:scope.tenant,accountId:scope.accountId,
  route:change.route,enabled:true,verifiedIdentity:true,ownerApprovalId:change.ownerApprovalId,approvalVersion:change.approvalVersion});
 return next;
}
function sameScope(v,ctx){
 return v&&v.groupId===ctx.groupId&&v.accountId===ctx.accountId&&v.tenant===ctx.tenant;
}
function lineKey(ctx,orderId,sourceMessageId,assetHash){
 return key([ctx.tenant,ctx.accountId,ctx.groupId,orderId,sourceMessageId,assetHash]);
}
function validReceipt(r,item,ctx,orderId,route){
 // Receipt is supplied by a trusted upstream copy verifier. It explicitly binds
 // source, target, bytes, physical specs and verified reopening, never mere UI clicks.
 return sameScope(r,ctx)&&r.orderId===orderId&&r.sourceMessageId===item.sourceMessageId&&
  r.assetHash===item.hash&&r.destinationHash===item.hash&&r.sizeBytes===item.sizeBytes&&
  r.destinationSizeBytes===item.sizeBytes&&r.destination===route&&id(r.receiptId)&&
  r.verified===true&&r.source==='trusted_copy_verifier'&&r.reopened===true&&
  r.physicalSpecVerified===true&&r.widthCm===item.widthCm&&r.heightCm===item.heightCm&&
  r.quantity===item.quantity&&r.material===item.material&&r.lineKey===item.lineKey;
}
function run(input={}){
 const out={role:ROLE,status:'ok',findings:[],actions:[],needsOwner:[]};
 const {scope,context:ctx}=input;
 const hold=reason=>{out.status='hold';out.needsOwner.push(reason);return out;};
 // Do not inspect message text/assets for out-of-scope group IDs. Names alone
 // cannot enable a group, even when a pending alias or fly customer matches.
 if(!validScope(scope)||!ctx||!GROUP.test(ctx.groupId)||ctx.tenant!==scope.tenant||
    ctx.accountId!==scope.accountId||ctx.groupVerified!==true||ctx.transportVerified!==true){
  out.findings.push({scope:'not_verified'});return out;
 }
 const g=scope.groups.find(v=>v.groupId===ctx.groupId);
 if(!g){out.findings.push({scope:'not_allowlisted'});return out;}
 out.findings.push({scope:'allowlisted',approvalVersion:g.approvalVersion});
 const order=input.order||{},orderId=order.id;
 const propose=(type,payload)=>out.actions.push({type,orderId:orderId??null,payload:{...payload,actionKey:key([ctx.tenant,ctx.accountId,ctx.groupId,orderId,type,payload]),proposalOnly:true}});
 if(!id(orderId)||!sameScope(order,ctx)||order.bindingVerified!==true) {
  propose('fly_order_review',{reason:'ربط المجموعة والأوردر يحتاج تحقق'});return hold('أوردر غير محدد أو غير مرتبط بالمجموعة بدليل');
 }
 if(['cancelled','delivered','archived','printed'].includes(normalize(order.status)))return hold('الأوردر مغلق أو مطبوع؛ لا تكرر');
 const raw=Array.isArray(input.messages)?input.messages:[];
 if(raw.some(m=>!sameScope(m,ctx)||m.verifiedTransport!==true||m.orderId!==orderId||!id(m.id)))return hold('تعارض هوية رسالة/أوردر/مجموعة؛ افصل الطلب');
 const msgById=new Map();
 for(const m of raw){
  if(msgById.has(m.id)&&key(msgById.get(m.id))!==key(m))return hold('رسالة متكررة ببيانات متعارضة');
  msgById.set(m.id,m);
 }
 const inbound=[...msgById.values()].filter(m=>['in','inbound','incoming'].includes(m.direction));
 if(!inbound.length)return out;
 const replies=new Set([...msgById.values()].filter(m=>['out','outbound','outgoing'].includes(m.direction)&&m.verifiedShopIdentity===true&&id(m.replyToMessageId)).map(m=>m.replyToMessageId));
 const reactions=Array.isArray(input.reactions)?input.reactions:[];
 const completed=m=>reactions.some(r=>sameScope(r,ctx)&&r.orderId===orderId&&r.messageId===m.id&&r.reaction==='👍'&&r.verified===true&&r.actorRole==='shop')||
  (m.shopCompleted===true&&m.verifiedShopReaction===true&&m.reactionBy==='shop');
 const active=inbound.filter(m=>!completed(m));
 const done=inbound.filter(completed).map(m=>m.id);
 if(done.length)propose('fly_completed_noop',{messageIds:done,reason:'لايك المحل على رسالة محددة، لن نكرر تجهيزها',notPrintedDeliveredPaid:true});
 if(!active.length)return out;
 const sourceMessageIds=active.map(m=>m.id),text=normalize(active.map(m=>m.text||'').join('\n'));
 const meta={sourceMessageIds,groupId:ctx.groupId};
 const workflow=text.replace(/(?:بدون|من غير|عدم|ممنوع)\s+(?:اي\s+)?(?:تغيير|تعديل)\s+(?:ال)?ملامح/g,'');
 const intent=order.intent;
 // No design role is invoked here: all unclear/design/revision/cancellation,
 // financial, voice or multiple item requests go to owner or general intake.
 if(active.some(m=>m.type&&!['text','image','document'].includes(m.type)||m.needsReview===true)||
  /الغاء|الغيه|الغي|متطبعش|متبعتش|وقف الطلب|عدل|تعديل|تغيير|غير الاسم|بدل الاسم|شكوى|تعويض|استرداد|خصم|عربون|حوالة|بنك|تصميم|صمم|اعملي|استخرج|ليزر|حفر|فيكتور|\bdxf\b/.test(workflow)||
  ['cancel','revision','design','laser','complaint','payment'].includes(intent)){
  propose('fly_owner_review',{...meta,reason:'استثناء أو تصميم/تعديل يحتاج مراجعة خارج سعدون'});return hold('طلب غير جاهز للطباعة على الطاير');
 }
 // Reuse approved quote checker. Never send automatically, even known quotes.
 const price=intent==='price'||/بكام|السعر|التكلفة|كام جنيه/.test(text);
 const status=intent==='status'||/جاهز|خلص|استلام|فين الطلب/.test(text)&&/[؟?]|فين|لسه|امتى/.test(text);
 if(price||status){
  if(active.every(m=>replies.has(m.id)))return out;
  if(price&&status){propose('fly_owner_review',{...meta,reason:'استفسار سعر وحالة مختلط'});return hold('راجع السؤالين');}
  let draft=price?verifiedQuote(order,input.rules||{},input.now):null;
  if(status&&order.customerVerified===true&&order.statusVerified===true&&order.statusSource==='TrendOS'&&id(order.statusRecordVersion)&&typeof order.statusLabel==='string'&&order.statusLabel.trim()){
   draft={text:'حالة الأوردر على المنصة: '+order.statusLabel.trim().slice(0,120)+'.',statusRecordVersion:order.statusRecordVersion};
  }
  if(!draft){propose('fly_owner_review',{...meta,reason:'سعر أو حالة تحتاج تحقق من المصدر'});return hold('السعر/الحالة غير مؤكدين');}
  propose('fly_draft_reply',{...meta,...draft,verified:true,requiresVerifiedDedicatedRuntime:true,requiresSendAuthorization:true});return out;
 }
 // Explicit request and verified artifact list are mandatory. A customer alias,
 // a filename, image upload or known shop group cannot classify a file as print-ready.
 const req=order.requirements||{},expected=order.expectedAssets;
 if(intent!=='ready_print'||order.readyFileProvided!==true||req.explicit!==true||!positive(req.widthCm)||
   !positive(req.heightCm)||!integer(req.quantity)||typeof req.material!=='string'||!req.material.trim()||
   !Array.isArray(expected)||!expected.length||expected.some(e=>!e||!id(e.assetId)||!id(e.sourceMessageId)||!hash(e.hash)||!integer(e.quantity))){
  propose('fly_owner_review',{...meta,reason:'ملف جاهز ومقاس/عدد/خامة وقائمة ملفات مؤكدة مطلوبة'});return hold('متطلبات الطباعة غير كاملة');
 }
 const allAssets=Array.isArray(input.assets)?input.assets:[];
 const expectedActive=expected.filter(e=>sourceMessageIds.includes(e.sourceMessageId));
 // Every active media message must link to an explicit artifact. Do not silently
 // ignore newly attached assets; text messages containing instructions may coexist.
 if(!expectedActive.length||expected.some(e=>!inbound.some(m=>m.id===e.sourceMessageId))||
  active.some(m=>['image','document'].includes(m.type)&&!expectedActive.some(e=>e.sourceMessageId===m.id))||
  allAssets.some(a=>a&&sameScope(a,ctx)&&a.orderId===orderId&&sourceMessageIds.includes(a.sourceMessageId)&&!expectedActive.some(e=>e.assetId===a.id&&e.sourceMessageId===a.sourceMessageId&&e.hash===a.hash)))
   return hold('مرفق جديد/غير مربوط بقائمة الملفات الحالية');
 const ids=new Set(),hashes=new Map(),lines=new Map(),max=integer(input.maxFileBytes)&&input.maxFileBytes<=1024*1024*1024?input.maxFileBytes:256*1024*1024;
 for(const e of expectedActive){
  const fingerprint=key([e.assetId,e.sourceMessageId,e.hash,e.quantity]);
  if(ids.has(fingerprint))continue;
  ids.add(fingerprint);
  const matches=allAssets.filter(a=>a&&a.id===e.assetId&&a.sourceMessageId===e.sourceMessageId);
  if(!matches.length||matches.some(a=>key(a)!==key(matches[0])))return hold('ملف مفقود أو بيانات متعارضة');
  const a=matches[0];
  if(!sameScope(a,ctx)||a.orderId!==orderId||a.role!=='print'||a.validated!==true||a.printReady!==true||
   a.formatVerified!==true||a.physicalSpecVerified!==true||!hash(a.hash)||a.hash!==e.hash||!integer(a.sizeBytes)||a.sizeBytes>max||
   !Object.hasOwn(MIME,a.format)||MIME[a.format]!==a.mime||a.widthCm!==req.widthCm||a.heightCm!==req.heightCm||
   a.material!==req.material||a.quantity!==e.quantity)return hold('ملف غير صالح أو حجمه/نوعه/مقاسه/عدده/خامته غير مطابق');
  // Identical duplicate metadata dedups. A repeat hash tied to a different
  // order line or source message may mean more copies; don't silently guess.
  const lk=lineKey(ctx,orderId,e.sourceMessageId,a.hash);
  if(hashes.has(a.hash)&&hashes.get(a.hash)!==fingerprint)return hold('نفس الملف مكرر على بند آخر؛ أكد العدد');
  hashes.set(a.hash,fingerprint);
  if(lines.has(lk)&&lines.get(lk).assetId!==e.assetId)return hold('تكرار الملف بأكثر من معرف؛ أكد العدد');
  lines.set(lk,{assetId:e.assetId,sourceMessageId:e.sourceMessageId,hash:a.hash,sizeBytes:a.sizeBytes,
    widthCm:a.widthCm,heightCm:a.heightCm,quantity:e.quantity,material:a.material,lineKey:lk});
 }
 const items=[...lines.values()];
 // Don't double count prior completed messages' quantities or infer multipliers.
 // The total for this active set must be explicitly declared and checked.
 if(items.reduce((n,a)=>n+a.quantity,0)!==req.quantity)return hold('عدد النسخ للملفات الحالية لا يساوي العدد المطلوب');
 const receipts=Array.isArray(input.copyReceipts)?input.copyReceipts:[];
 for(const item of items){
  const candidates=receipts.filter(r=>r&&r.lineKey===item.lineKey);
  if(candidates.some(r=>!validReceipt(r,item,ctx,orderId,g.route))||
   candidates.length>1&&candidates.some(r=>key(r)!==key(candidates[0])))return hold('إيصال حفظ متعارض؛ تحقق قبل إعادة النسخ أو اللايك');
 }
 const copied=items.filter(item=>receipts.some(r=>validReceipt(r,item,ctx,orderId,g.route)));
 const pending=items.filter(item=>!copied.includes(item));
 // Caller must use a durable copy ledger with an atomic per-line claim. A prior
 // uncertain action must be reconciled rather than repeated merely because the
 // success receipt has not arrived. This module does not acquire claims itself.
 const claims=Array.isArray(input.copyClaims)?input.copyClaims:[];
 for(const item of pending){
  const prior=claims.filter(c=>c&&c.lineKey===item.lineKey);
  if(prior.some(c=>!sameScope(c,ctx)||c.orderId!==orderId||c.assetHash!==item.hash||
   c.source!=='trusted_copy_ledger'||c.verified!==true||!id(c.claimId)||
   c.state!=='RELEASED'||c.safeToRetry!==true)){
   propose('fly_owner_review',{...meta,lineKey:item.lineKey,reason:'نسخ سابق غير محسوم؛ تحقق من الإيصال قبل الإعادة'});
   return hold('محاولة نسخ سابقة تحتاج تسوية منعًا للتكرار');
  }
 }
 if(pending.length){
  propose('fly_stage_print',{...meta,destination:g.route,items:pending,needsTrustedCopyReceipt:true,requiresAtomicLineClaim:true,neverPrint:true,
    groupApprovalVersion:g.approvalVersion});
  out.findings.push({verifiedCopies:copied.length,pendingCopies:pending.length});
  return out;
 }
 // All file messages in this batch must have verified receipt. Do not react
 // to mere instructions, attempted copies, shop conversation, or a new version.
 const preparedMessageIds=[...new Set(items.map(a=>a.sourceMessageId))];
 for(const m of preparedMessageIds){
  propose('fly_propose_ready_marker',{groupId:ctx.groupId,messageId:m,receiptIds:[...new Set(items.filter(a=>a.sourceMessageId===m)
   .flatMap(a=>receipts.filter(r=>validReceipt(r,a,ctx,orderId,g.route)).map(r=>r.receiptId)))],
   evidence:'all_files_verified_saved',destination:g.route,reaction:'👍',actor:'shop',
   readyPreparationOnly:true,notPrintedDeliveredPaid:true,requiresVerifiedDedicatedRuntime:true,requiresExecutionAuthorization:true});
 }
 out.findings.push({verifiedCopies:copied.length,prepared:true,notPrintedDeliveredPaid:true});
 return out;
}
module.exports={run,createScope,changeScope,lineKey,validReceipt,ROLE};
