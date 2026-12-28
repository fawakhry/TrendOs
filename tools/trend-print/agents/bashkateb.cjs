'use strict';
// TP-46 Bashkateb / باشكاتب: proposal-only coordinator, not an execution adapter.
// No browser, WhatsApp, platform write, file copy, model invocation or machine I/O.
const {createHash}=require('node:crypto');
const platform=require('./roles/platform.cjs');
const roles=Object.freeze({dtf:require('./roles/dtf.cjs').run,saadoun:require('./roles/saadoun.cjs').run,design:require('./roles/design.cjs').run});
const ROLE='bashkateb', POL=Object.freeze({mode:'PROPOSAL_ONLY',customerSend:false,platformWrite:false,machineOperation:false,paidApi:false,creativeGenerationByAgent:false,designDestination:'regular_chatgpt_new_chat'});
const ID=/^[A-Za-z0-9_-]{1,100}$/, MID=/^[^\s\u0000-\u001f]{1,220}$/, SHA=/^[a-f0-9]{64}$/, GROUP=/^[0-9]{5,30}(?:-[0-9]{1,20})?@g\.us$/, PEER=/^[0-9]{5,30}(?:@(?:s\.whatsapp\.net|c\.us))?$/;
const id=x=>typeof x==='string'&&ID.test(x),mid=x=>typeof x==='string'&&MID.test(x),hash=x=>typeof x==='string'&&SHA.test(x),integer=x=>Number.isSafeInteger(x)&&x>0;
const stable=x=>x===null||typeof x!=='object'?x:Array.isArray(x)?x.map(stable):Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])]));
const digest=x=>createHash('sha256').update(JSON.stringify(stable(x))).digest('hex');
const same=(a,b)=>digest(a)===digest(b);
const upper=x=>String(x??'').trim().toUpperCase();
const terminal=new Set(['DONE','CLOSED','COMPLETED','COMPLETE','PRINTED','READY_PICKUP','DELIVERED','ARCHIVED','CANCELLED','CANCELED','XX','تم الانتهاء','تم التسليم','تم الطباعة','ملغي']);
const allowed=Object.freeze({dtf:new Set(['dtf_prepare_layout','dtf_ready_receipt','dispatch_regular_chatgpt_design']),saadoun:new Set(['fly_order_review','fly_owner_review','fly_completed_noop','fly_draft_reply','fly_stage_print','fly_propose_ready_marker']),design:new Set(['dispatch_regular_chatgpt_design','route_print_preflight','route_laser_preflight','review_proof_owner'])});
function base(){return {role:ROLE,status:'ok',disposition:'NOOP',target:null,policy:POL,findings:[],actions:[],needsOwner:[],handoff:null};}
function hold(o,code,message){o.status='hold';o.disposition='HOLD';o.findings.push({code,message});o.needsOwner.push({code,message});o.actions=[];o.handoff=null;delete o.privateManifest;return o;}
function noop(o,code,message){o.disposition='NOOP';o.findings.push({code,message});return o;}
function scopeOf(x){
 if(!x||!id(x.tenant)||!mid(x.accountId)||!id(x.customerId))return null;
 const g=typeof x.groupId==='string'&&GROUP.test(x.groupId),p=typeof x.peer==='string'&&PEER.test(x.peer);
 if(g===p)return null;
 return {tenant:x.tenant,accountId:x.accountId,customerId:x.customerId,chatType:g?'group':'peer',chatId:g?x.groupId:x.peer};
}
function scoped(x,scope,order){
 const a=scopeOf(x);return !!a&&same(a,scope)&&x.orderId===order.id&&x.orderVersion===order.version;
}
function uniqueBy(items,k){
 const m=new Map();
 for(const item of items){
  if(!item||!mid(item[k]))throw Error('missing identity');
  if(m.has(item[k])&&!same(m.get(item[k]),item))throw Error('conflicting identity');
  m.set(item[k],item);
 }
 return [...m.values()];
}
function expectedHash(e){return e.sourceHash??e.hash??e.sha256;}
function mediaHash(a){return a.sha256??a.hash;}
function validMedia(a){
 const h=mediaHash(a);
 return hash(h)&&!(a.sha256&&a.hash&&a.sha256!==a.hash)&&
  integer(a.sizeBytes)&&a.sizeBytes<=256*1024*1024&&a.reopened===true&&a.formatVerified===true&&
  (a.verified===true||a.validated===true)&&a.inspectionSource==='trusted_media_verifier';
}
function statusOf(o){
 const raw=o.status??o.state, a=platform.canonical(raw);
 const b=o.status!==undefined&&o.state!==undefined?platform.canonical(o.state):a;
 if(terminal.has(upper(raw))&&(!(o.status!==undefined&&o.state!==undefined)||upper(o.status)===upper(o.state)||a===b))return 'TERMINAL';
 if(typeof a!=='string'||typeof b!=='string'||a!==b)return null;
 return a;
}
function targetOf(o){
 const route=String(o.route??'').toLowerCase(),category=String(o.category??'').toLowerCase();
 if(route==='dtf'||category==='dtf')return 'dtf';
 if(route==='laser'||category==='laser'||o.intent==='laser')return 'unsupported';
 const design=o.intent==='design'||o.designRequired===true||o.requiresDesign===true;
 const ready=o.intent==='ready_print'&&o.readyFileProvided===true;
 if(design&&ready)return 'ambiguous';
 if(design)return 'design';
 if(ready)return 'saadoun';
 return null;
}
function handoffKey(h){return digest([h.tenant,h.orderId,h.orderVersion,h.scopeHash,h.target,h.manifestHash,h.factsHash]);}
function validateHandoff(h){
 return h&&h.schemaVersion===1&&id(h.tenant)&&id(h.orderId)&&integer(h.orderVersion)&&['dtf','saadoun','design'].includes(h.target)&&hash(h.scopeHash)&&hash(h.manifestHash)&&hash(h.factsHash)&&hash(h.handoffKey)&&handoffKey(h)===h.handoffKey&&h.mode==='PROPOSAL_ONLY';
}
// Source records must come from verified adapters, not model guesses, phone/title similarity
// or free-text instructions. The coordinator deliberately rejects unknown/mixed context.
function run(input={}){
 const out=base();
 try{
  const o=input.order,ctx=input.context,scope=scopeOf(ctx);
  if(!o||!ctx||!scope||ctx.transportVerified!==true||ctx.customerVerified!==true||
    (scope.chatType==='group'?ctx.groupVerified!==true:ctx.peerVerified!==true)||
    !id(o.id)||!integer(o.version)||o.verified!==true||o.source!=='TrendOS'||
    o.bindingVerified!==true||!same(scopeOf(o),scope))
   return hold(out,'UNVERIFIED_ORDER_SCOPE','لازم ربط الأوردر والعميل والمجموعة أو المحادثة بدليل من المنصة والواتساب.');
  out.orderId=o.id;out.orderVersion=o.version;
  const status=statusOf(o);
  if(!status)return hold(out,'UNKNOWN_OR_CONFLICTING_STATUS','حالة الأوردر غير مؤكدة أو متعارضة.');
  if(status==='TERMINAL'||terminal.has(status)||o.cancelled===true)
    return noop(out,'ORDER_ALREADY_CLOSED','أوردر منتهي أو مطبوع أو جاهز للاستلام؛ لا إعادة تجهيز.');
  if(o.shopCompleted===true){
   if(o.verifiedShopReaction===true)return noop(out,'SHOP_WORK_ALREADY_COMPLETED','إنجاز موثّق من المحل؛ لا تكرر، وليس دليل تسليم أو دفع.');
   return hold(out,'UNVERIFIED_COMPLETION','علامة الإنجاز غير مؤكدة؛ راجعها قبل التكرار.');
  }
  const verified=platform.run({order:o,operation:{kind:'inspect'}});
  if(verified.status!=='ok'||verified.actions.length)return hold(out,'PLATFORM_SNAPSHOT_INVALID','تعذر التحقق من سجل المنصة الحالي.');
  out.findings.push({code:'VERIFIED_PLATFORM_ORDER',status});
  const target=targetOf(o);
  if(!target||target==='unsupported'||target==='ambiguous')return hold(out,'ROUTE_UNCONFIRMED','حدد المسار صراحة: DTF أو طباعة جاهزة أو تصميم؛ لا نخمن من اسم العميل.');
  out.target=target;
  if(['HOLD','DESIGNING','AWAITING_APPROVAL','IN_PRODUCTION'].includes(status)||target==='design'&&status==='READY_PRINT')
   return hold(out,'ORDER_NEEDS_RECONCILIATION','الحالة الحالية تحتاج مراجعة أو اعتمادًا أو متابعة التنفيذ؛ لا إحالة مكررة.');
  if(target!=='design'&&scope.chatType!=='group')
   return hold(out,'SPECIALIST_GROUP_NOT_VERIFIED','المختص الحالي يتطلب مجموعة مصرحًا بها؛ المحادثة الفردية تحتاج مراجعة/ربط آمن.');
  if(o.revisionRequested===true||o.newArtworkAfterProof===true||o.approvalRevoked===true)
   return hold(out,'ORDER_REVISION_PENDING','المرفقات أو الاعتماد تغيروا؛ تحقق من نسخة الأوردر الجديدة.');
  if(o.expectedAssetsVerified!==true||!Array.isArray(o.expectedAssets)||!Array.isArray(input.messages)||!Array.isArray(input.assets)||
    o.expectedAssets.length>1000||input.assets.length>1000||input.messages.length>2000)
   return hold(out,'EXPECTED_SOURCE_LIST_MISSING','قائمة المرفقات الأصلية المرتبطة بالأوردر غير مؤكدة.');
  const messages=uniqueBy(input.messages,'id'),assets=uniqueBy(input.assets,'id');
  if(messages.some(m=>!scoped(m,scope,o)||m.verifiedTransport!==true)||
     assets.some(a=>!scoped(a,scope,o)||!validMedia(a)))return hold(out,'CROSS_ORDER_OR_INVALID_SOURCE','رسالة/مرفق خارج هذا العميل أو الأوردر، أو لم يتم التحقق من الملف.');
  const src=new Map(messages.map(m=>[m.id,m])), byAsset=new Map(assets.map(a=>[a.id,a]));
  const expected=uniqueBy(o.expectedAssets,'assetId'),selected=[],seenHashes=new Set();
  for(const e of expected){
   const m=src.get(e.sourceMessageId),a=byAsset.get(e.assetId),h=expectedHash(e);
   if(!m||!['in','inbound','incoming','customer','client'].includes(m.direction)||!a||!hash(h)||
    (e.sourceHash&&e.hash&&e.sourceHash!==e.hash)||a.sourceMessageId!==m.id||mediaHash(a)!==h||
    (e.role!==undefined&&e.role!==a.role)||!['original','original_photo','customer_photo','source_photo','print','reference','ref','style_reference','print_file','ready_file'].includes(a.role)||
    (target!=='design'&&a.role!=='reference'&&!integer(e.quantity)))
    return hold(out,'SOURCE_MISSING_OR_MISMATCH','ملف أو رسالة أو هاش أو دور غير مطابق لقائمة الأوردر.');
   if(seenHashes.has(h))return hold(out,'DUPLICATE_ARTWORK_AMBIGUOUS','نفس البصمة مرتبطة بأكثر من بند؛ أكد العدد دون تكرار.');
   seenHashes.add(h);selected.push({assetId:a.id,sourceMessageId:m.id,sha256:h,sizeBytes:a.sizeBytes,role:a.role,quantity:e.quantity??null});
  }
  if(assets.some(a=>!expected.some(e=>e.assetId===a.id)))
   return hold(out,'UNEXPECTED_ASSET','مرفق زائد غير مربوط بقائمة الأوردر؛ اعزله ولا تخلطه بالملفات المعتمدة.');
  if(messages.some(m=>['image','document'].includes(m.type)&&['in','inbound','incoming','customer','client'].includes(m.direction)&&!selected.some(s=>s.sourceMessageId===m.id)))
   return hold(out,'UNBOUND_MEDIA_MESSAGE','رسالة مرفق وارد بلا أصل محدد؛ لا تحول سياقًا ناقصًا.');
  if(target!=='design'&&(!selected.length||!selected.some(s=>s.role!=='reference')))
   return hold(out,'SOURCE_REQUIRED','لا يوجد ملف طباعة/أصل مؤكد.');
  const reactionList=Array.isArray(input.reactions)?input.reactions:[];
  if(reactionList.some(r=>!scoped(r,scope,o)||!src.has(r.messageId)||r.verified!==true))
   return hold(out,'UNVERIFIED_REACTION_SCOPE','إشارة رد فعل من سجل غير مربوط بهذا الأوردر.');
  if(messages.some(m=>m.shopCompleted===true&&!(m.verifiedShopReaction===true&&m.reactionBy==='shop')))
   return hold(out,'UNVERIFIED_COMPLETION','علامة إنجاز لم يتم التحقق أن مصدرها المحل.');
  const completed=m=>m.shopCompleted===true&&m.verifiedShopReaction===true&&m.reactionBy==='shop'||
   reactionList.some(r=>r.messageId===m.id&&r.actorRole==='shop'&&r.reaction==='👍');
  const sourceIds=[...new Set(selected.map(s=>s.sourceMessageId))];
  const done=sourceIds.filter(m=>completed(src.get(m)));
  if(done.length&&done.length===sourceIds.length)return noop(out,'ALL_SOURCE_LINES_COMPLETED','كل مرفقات الأوردر عليها إنجاز المحل؛ لا تكرر التجهيز.');
  if(done.length||messages.some(m=>completed(m)))return hold(out,'PARTIAL_COMPLETION','بعض البنود متجهزة؛ راجع الإيصالات قبل تكرار الأوردر.');
  // Private manifest uses opaque identity hashes; a local operator may map the
  // verified customer display label in a private Downloads manifest, never GitHub.
  selected.sort((a,b)=>a.assetId.localeCompare(b.assetId));
  const scopeHash=digest(scope),manifest={schemaVersion:1,scopeHash,orderId:o.id,orderVersion:o.version,sourceList:selected,
   folderSegments:['باشكاتب','tenant-'+digest(scope.tenant).slice(0,24),'customer-'+digest([scope.tenant,scope.customerId]).slice(0,24),o.id,'v'+o.version]};
  const manifestHash=digest(manifest);
  // Bind not only bytes but physical requirements, source messages, and verified
  // role input. A changed plan at the same order version conflicts in durable ledger.
  const boundOrder={...o,expectedAssets:expected.slice().sort((a,b)=>a.assetId.localeCompare(b.assetId))};
  const req=boundOrder.requirements||{};
  if(target==='design'&&req.explicit===true){
   if(req.widthCm!==undefined&&boundOrder.widthCm!==undefined&&boundOrder.widthCm!==req.widthCm||
      req.heightCm!==undefined&&boundOrder.heightCm!==undefined&&boundOrder.heightCm!==req.heightCm)
     return hold(out,'DIMENSION_CONFLICT','مقاس التصميم متعارض مع متطلبات الأوردر.');
   boundOrder.widthCm=boundOrder.widthCm??req.widthCm;
   boundOrder.heightCm=boundOrder.heightCm??req.heightCm;
  }
  const factsHash=digest({order:boundOrder,context:ctx,messages,assets:assets.slice().sort((a,b)=>a.id.localeCompare(b.id)),
   mediaSettings:input.mediaSettings??null,command:input.command??null,scope:input.scope??null,proofs:input.proofs??[],approvals:input.approvals??[],rulesVersion:input.rules?.version??null});
  const delegate=roles[target]({...input,order:boundOrder,messages,assets,reactions:reactionList});
  if(!delegate||delegate.role!==target||!['ok','hold'].includes(delegate.status)||!Array.isArray(delegate.actions)||
    delegate.actions.some(a=>!a||a.orderId!==o.id||!allowed[target].has(a.type)||a.payload?.automaticPrint===true||a.payload?.automaticSend===true||a.payload?.customerSendAuthorized===true||a.payload?.printAuthorized===true))
    return hold(out,'SPECIALIST_INVALID','المختص أعاد نتيجة غير صالحة؛ اعزل الأوردر للمراجعة.');
  out.specialist={role:target,status:delegate.status,findings:delegate.findings,needsOwner:delegate.needsOwner,proposals:delegate.actions};
  // A specialist HOLD can contain a legitimate preview for owner review (e.g. DTF
  // background-only brief). Keep preview visible but unclaimable and never execute.
  if(delegate.status==='hold')return hold(out,'SPECIALIST_NEEDS_REVIEW','المختص حدّد نواقص أو اعتمادًا مطلوبًا؛ راجع المقترحات بدون تنفيذ.');
  const proposalTypes=delegate.actions.map(a=>a.type);
  const dispatchable=target==='design'?proposalTypes.includes('dispatch_regular_chatgpt_design'):
   target==='dtf'?proposalTypes.includes('dtf_prepare_layout'):proposalTypes.includes('fly_stage_print');
  if(!dispatchable){
   if(proposalTypes.some(t=>['dtf_ready_receipt','fly_propose_ready_marker','fly_completed_noop'].includes(t)))
    return noop(out,'SPECIALIST_ALREADY_PREPARED','المختص سجّل تجهيزًا سابقًا؛ لا تكرر ولا تعتبره طباعة أو تسليمًا.');
   return hold(out,'SPECIALIST_NO_ELIGIBLE_PREPARE','لا يوجد اقتراح تجهيز مطابق للمسار؛ يحتاج مراجعة.');
  }
  const h={schemaVersion:1,mode:'PROPOSAL_ONLY',tenant:scope.tenant,orderId:o.id,orderVersion:o.version,scopeHash,target,manifestHash,factsHash};
  h.handoffKey=handoffKey(h);out.disposition='HANDOFF_PROPOSED';out.handoff=h;out.privateManifest=manifest;
  out.actions=[{type:'bashkateb_handoff_proposal',orderId:o.id,payload:{handoff:h,localDestinationOnly:true,requiresAtomicClaim:true,requiresVerifiedReceipt:true,requiresExecutionAuthorization:true,automaticPrint:false,automaticSend:false,platformWrite:false}}];
  return out;
 }catch{return hold(out,'ISOLATED_INVALID_INPUT','تعذر التحقق من هذا الأوردر؛ بقية الأوردرات لا تتأثر.');}
}
function planBatch(inputs){
 if(!Array.isArray(inputs))throw Error('orders array required');
 const out=inputs.map(run),map=new Map();
 for(let i=0;i<out.length;i++){
   const o=inputs[i]?.order;
   if(!o||o.verified!==true||o.source!=='TrendOS'||!id(o.tenant)||!id(o.id)||!integer(o.version))continue;
   const key=digest([o.tenant,o.id,o.version]);const seen=map.get(key)||[];seen.push(i);map.set(key,seen);
 }
 for(const indexes of map.values()){
   if(indexes.length<2)continue;
   const valid=indexes.filter(i=>out[i].handoff);
   if(!valid.length)continue;
   const hashes=new Set(valid.map(i=>out[i].handoff.handoffKey));
   if(hashes.size>1||valid.length!==indexes.length){for(const i of indexes)hold(out[i],'DUPLICATE_ORDER_CONFLICT','أكثر من سياق لنفس رقم/نسخة الأوردر؛ لا إحالة حتى التسوية.');}
   else for(const i of indexes.slice(1)){out[i].actions=[];out[i].handoff=null;delete out[i].privateManifest;noop(out[i],'DUPLICATE_HANDOFF','نسخة طبق الأصل؛ اكتف بالإحالة الأولى.');}
 }
 return out;
}
module.exports={ROLE,POL,run,planBatch,validateHandoff,handoffKey,digest};
