'use strict';
// Deterministic supervisor. Agent outputs are recommendations, never side effects.
const {createHash}=require('node:crypto');
const ALLOW=Object.freeze({
 whatsapp:new Set(['intake_review','draft_reply','design_brief','print_intake_review','order_status_review','completed_noop']),
 platform:new Set(['propose_create_order','draft_status_reply','propose_status_transition']),
 design:new Set(['dispatch_regular_chatgpt_design','route_print_preflight','route_laser_preflight','review_proof_owner']),
 print:new Set(['hold_print_candidate','propose_daily_rollover','stage_print_candidate','prepare_print_layout'])
});
const ACT=Object.freeze({mode:'PROPOSAL_ONLY',customerSend:false,platformWrite:false,paidApi:false,designEngine:'REGULAR_CHATGPT_ONLY',machineOperation:false});
const clone=x=>structuredClone(x);
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const completed=x=>x.order?.shopCompleted===true;
const {roleMarkers}=require('./reactions.cjs');
const allowedKind=new Set(['intake','create','status','transition','design','print','rollover','review']);
function defaultRoles(){return Object.fromEntries(Object.keys(ALLOW).map(role=>[role,require('./roles/'+role+'.cjs').run]));}
function run(input,{roles=defaultRoles(),rulebook}={}){
 if(!input||typeof input!=='object'||!input.order||typeof input.order!=='object')throw Error('order context required');
 const requested=input.operation?.kind||'intake';
 if(!allowedKind.has(requested))throw Error('unsupported operation');
 const existingId=typeof input.order.id==='string'&&input.order.id.trim()?input.order.id:null;
 const contextId=existingId||input.contextId||input.operation?.sourceEventId||input.order.sourceEventId;
 if(typeof contextId!=='string'||!contextId.trim()||(!existingId&&requested!=='create'))throw Error('verified order id or new source context required');
 const data=clone({...input,rules:rulebook??input.rules??{},messages:Array.isArray(input.messages)?input.messages:[],assets:Array.isArray(input.assets)?input.assets:[]});
 const kind=data.operation?.kind||'intake',id=existingId,results=[],actions=[],seen=new Set();
 let failed=false;
 function invoke(role,context=data){
  try{
   const out=roles[role](clone(context));
   if(!out||out.role!==role||!['ok','hold'].includes(out.status)||!Array.isArray(out.actions)||!Array.isArray(out.findings)||!Array.isArray(out.needsOwner))throw Error('bad role result');
   // All actions must be tied to the exact same order and limited to the role's proposal allowlist.
   if(out.actions.some(a=>!a||(a.orderId??null)!==id||!ALLOW[role].has(a.type)||a.payload?.automaticPrint===true||(!id&&role==='platform'&&a.type!=='propose_create_order')))throw Error('invalid proposal');
   const mapped=out.actions.map(a=>({...a,role,execution:'PROPOSAL_ONLY',actionId:digest([contextId,role,a.type,a.payload])}));
   for(const a of mapped){if(!seen.has(a.actionId)){seen.add(a.actionId);actions.push(a);}}
   const result={role,status:out.status,findings:clone(out.findings),needsOwner:clone(out.needsOwner),actionIds:mapped.map(x=>x.actionId)};
   results.push(result);return out;
  }catch{
   failed=true;results.push({role,status:'hold',findings:['تعذر التحقق من ناتج الإيجنت'],needsOwner:['مراجعة النظام قبل أي تنفيذ'],actionIds:[]});return null;
  }
 }
 let intake;
 if(data.messages.length||kind==='intake')intake=invoke('whatsapp');
 if(failed)return result();
 // A shop-completed item must not be re-created, redesigned, or prepared again.
 if(completed(data)||intake?.actions.some(a=>a.type==='completed_noop')){
  if(kind==='status')invoke('platform');
  return result();
 }
 if(['create','status','transition'].includes(kind))invoke('platform');
 if(kind==='design'||kind==='review')invoke('design');
 if(kind==='print'||kind==='rollover')invoke('print',{...data,operation:{...data.operation,kind:kind==='print'?'prepare':'rollover'}});
 if(kind==='intake'&&intake){
  const types=new Set(intake.actions.map(a=>a.type));
  if(types.has('order_status_review'))invoke('platform',{...data,operation:{...data.operation,kind:'status'}});
  if(intake.status==='ok'&&types.has('design_brief')){
   const req=data.order.requirements||{};
   const order=req.explicit===true?{...data.order,widthCm:data.order.widthCm??req.widthCm,heightCm:data.order.heightCm??req.heightCm}:data.order;
   invoke('design',{...data,order});
  }
  if(intake.status==='ok'&&types.has('print_intake_review')&&(data.order.readyPrint?.verified===true||data.order.state==='READY'||data.order.status==='READY'))invoke('print',{...data,operation:{...data.operation,kind:'prepare'}});
 }
 return result();
 function result(){
  const status=failed||results.some(r=>r.status==='hold')?'hold':'ok';
  // On uncertain/error outputs, side effects still do not happen and the owner sees proposals.
  return {schemaVersion:1,contextId,orderId:id,status,policy:ACT,roles:results,actions,roleMarkers:roleMarkers({order:data.order,results,completed:completed(data)||intake?.actions.some(a=>a.type==='completed_noop')}),needsOwner:results.flatMap(r=>r.needsOwner.map(detail=>({role:r.role,detail})))};
 }
}
// Existing signed queue remains authoritative; never activate legacy local creative renderer.
function makeQueuePreparer({resolveVerifiedContext,rulebook,roles}={}){
 if(typeof resolveVerifiedContext!=='function')throw Error('explicit resolver required');
 return async job=>{
  if(!job||typeof job.id!=='string'||!Array.isArray(job.events)||!job.events.length||job.events.some(e=>e.verifiedTransport!==true||e.phoneId!==job.phoneId||e.peer!==job.peer))return {state:'HOLD',reason:'الوارد غير موثوق'};
  let context;
  try{context=await resolveVerifiedContext(job);}catch{return {state:'HOLD',reason:'تعذر تحميل سياق الأوردر'};}
  if(!context||context.batchId!==job.id||context.tenant!==job.tenant||context.phoneId!==job.phoneId||context.peer!==job.peer||!context.order?.id)return {state:'HOLD',reason:'ربط الأوردر يحتاج مراجعة'};
  try{
   const messages=job.events.map(e=>({id:e.id,text:e.text||'',direction:'incoming',shopCompleted:false,type:e.type,mediaId:e.mediaId,needsReview:e.needsReview,replyTo:e.replyTo}));
   const plan=run({...context,messages,operation:{kind:'intake'}},{roles,rulebook});
   // HOLD is deliberate: this adapter does not dispatch a design, send, mutate platform or spool.
   return {state:'HOLD',reason:'مقترحات الإيجنتات جاهزة للمراجعة',plan:{supervisor:plan}};
  }catch{return {state:'HOLD',reason:'نتيجة الإيجنتات غير صالحة'};}
 };
}
module.exports={run,makeQueuePreparer,ACT};
