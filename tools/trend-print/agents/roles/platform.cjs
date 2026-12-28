'use strict'
// TrendOS offline proposal role. Reuses TP approval-workflow.cjs identity,
// version/proof.hash/approval.proofHash and printHash contract. No real I/O.
const STATUS=Object.freeze({NEW:'طلب جديد',HOLD:'هولد / مراجعة',DESIGNING:'جاري التصميم',AWAITING_APPROVAL:'في انتظار موافقة العميل',READY_PRINT:'جاهز للطباعة',IN_PRODUCTION:'جاري التنفيذ',PRINTED:'تمت الطباعة',READY_PICKUP:'جاهز للاستلام',DELIVERED:'تم التسليم',ARCHIVED:'الأرشيف',CANCELLED:'ملغي'})
const ALIASES=Object.freeze({...Object.fromEntries(Object.keys(STATUS).map(k=>[k,k])),NEW_ORDER:'NEW',WAIT_DETAILS:'HOLD',REVIEW:'AWAITING_APPROVAL',READY:'READY_PRINT',PRINTING:'IN_PRODUCTION',READY_FOR_PICKUP:'READY_PICKUP',READY_FOR_COLLECTION:'READY_PICKUP','طلب جديد':'NEW','هولد':'HOLD','مراجعة':'HOLD','متوقف':'HOLD','جاري التصميم':'DESIGNING','في انتظار موافقة العميل':'AWAITING_APPROVAL','مستني موافقة':'AWAITING_APPROVAL','جاهز للطباعة':'READY_PRINT','جاري التنفيذ':'IN_PRODUCTION','جاري الطباعة':'IN_PRODUCTION','تمت الطباعة':'PRINTED','جاهز للاستلام':'READY_PICKUP','تم التسليم':'DELIVERED','الأرشيف':'ARCHIVED','الارشيف':'ARCHIVED','ملغي':'CANCELLED','ملغى':'CANCELLED'})
const TRANSITIONS=Object.freeze({NEW:['HOLD','DESIGNING','READY_PRINT','CANCELLED'],HOLD:['DESIGNING','AWAITING_APPROVAL','READY_PRINT','CANCELLED'],DESIGNING:['HOLD','AWAITING_APPROVAL','CANCELLED'],AWAITING_APPROVAL:['HOLD','READY_PRINT','CANCELLED'],READY_PRINT:['HOLD','IN_PRODUCTION','CANCELLED'],IN_PRODUCTION:['HOLD','PRINTED'],PRINTED:['READY_PICKUP','HOLD'],READY_PICKUP:['DELIVERED','HOLD'],DELIVERED:['ARCHIVED'],ARCHIVED:[],CANCELLED:[]})
const text=x=>typeof x==='string'?x.trim():''
const key=x=>text(x).toUpperCase().replace(/[ -]/g,'_')
const canonical=x=>ALIASES[key(x)]||ALIASES[text(x)]||null
const id=x=>{const s=typeof x==='number'&&Number.isSafeInteger(x)&&x>=0?String(x):text(x);return /^[A-Za-z0-9_-]{1,100}$/.test(s)?s:null}
const providerId=x=>typeof x==='string'&&/^[A-Za-z0-9_.+=\/:-]{1,512}$/.test(x)
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const trendSource=x=>['TRENDOS','TREND_OS','TRENDOS_PLATFORM'].includes(key(x))
const verifiedOrder=o=>!!o&&!!id(o.id)&&o.verified===true&&trendSource(o.source)
const evidence=(op,kinds,orderId)=>{const e=op.evidence;return !!e&&e.verified===true&&providerId(e.id)&&kinds.includes(key(e.kind))&&id(e.orderId)===orderId&&trendSource(e.source)}
const result=()=>({role:'platform',status:'ok',findings:[],actions:[],needsOwner:[]})
function hold(out,code,message){out.status='hold';out.findings.push({code,message});out.needsOwner.push({code,message});return out}
function add(out,type,orderId,payload){out.actions.push({type,orderId,payload});return out}
function printGate(o,assets){
 const candidates=Array.isArray(assets)?assets.filter(a=>a&&['PRINT','PRINT_READY','ORIGINAL_PRINT'].includes(key(a.kind||a.role))):[]
 const active=candidates.filter(a=>a.active===true)
 if(active.length>1)return false
 const actual=active[0]||(candidates.length===1?candidates[0]:null)
 if(candidates.length&&(!actual||actual.validated!==true||!hash(actual.sha256||actual.hash)))return false
 const actualHash=actual?(actual.sha256||actual.hash):(o.currentPrintHash||o.printFileHash)
 if((!actual&&o.printFileVerified!==true)||!hash(actualHash))return false
 if(o.designRequired===false){const p=o.printReady;return !!p&&p.verified===true&&p.detailsVerified===true&&p.customerApproved===true&&(p.sha256||p.hash)===actualHash}
 const p=o.proof,a=o.approval,v=o.version
 return Number.isSafeInteger(v)&&v>0&&!!p&&!!a&&p.invalidated!==true&&a.revoked!==true&&a.verifiedTransport!==false&&hash(p.hash)&&hash(p.printHash)&&p.printHash===actualHash&&a.version===v&&a.proofHash===p.hash&&providerId(a.eventId)&&(p.version===undefined||p.version===v)&&(a.replyTo===undefined||(providerId(p.messageId)&&a.replyTo===p.messageId))
}
function create(out,input,op){
 const o=input.order||{},check=op.duplicateCheck||input.duplicateCheck
 if(id(o.id)){
  if(!verifiedOrder(o))return hold(out,'UNVERIFIED_EXISTING','مطلوب تأكيد هوية الأوردر القائم من TrendOS.')
  out.findings.push({code:'EXISTING_ORDER',message:'الأوردر موجود بالفعل؛ لا تكرر تسجيله.',orderId:id(o.id)});return out
 }
 const sourceEventId=op.sourceEventId||o.sourceEventId
 if(!providerId(sourceEventId)||!text(o.customer)||!text(o.category))return hold(out,'MISSING_ORDER_IDENTITY','يلزم ربط رسالة مؤكدة بالعميل والقسم قبل التسجيل.')
 if(!check||check.verified!==true||!trendSource(check.source)||check.sourceEventId!==sourceEventId||!Array.isArray(check.matches))return hold(out,'DUPLICATE_CHECK_REQUIRED','راجع TrendOS أولًا بحثًا عن أوردر مطابق لنفس الرسالة.')
 if(check.matches.length>0)return hold(out,'DUPLICATE_OR_AMBIGUOUS','ظهر أوردر محتمل؛ اربطه بعد التأكد بدل تسجيل أوردر جديد.')
 return add(out,'propose_create_order',null,{sourceEventId,customer:text(o.customer),category:text(o.category),initialStatus:'NEW',idempotencyKey:'trendos-create:'+sourceEventId,preconditions:{verifiedDuplicateCheck:true,noMatches:true},requiresOwnerApproval:true})
}
function run(input={}){
 if(!input||typeof input!=='object')input={}
 const out=result(),o=input.order||{},op=input.operation||{},kind=key(op.kind||'inspect')
 if(['CREATE','CREATE_ORDER','NEW_ORDER','REGISTER'].includes(kind))return create(out,input,op)
 if(!verifiedOrder(o))return hold(out,'VERIFIED_SNAPSHOT_REQUIRED','لازم قراءة حالة الأوردر الحالية من TrendOS والتحقق من رقمه.')
 const orderId=id(o.id),from=canonical(o.status||o.state)
 if(op.orderId!==undefined&&id(op.orderId)!==orderId)return hold(out,'ORDER_ID_MISMATCH','رقم الأوردر المطلوب مختلف عن السجل المتحقق.')
 if(!from)return hold(out,'UNKNOWN_STATUS','حالة الأوردر غير معروفة؛ لا يمكن الرد أو النقل بالتخمين.')
 out.findings.push({code:'VERIFIED_ORDER_STATUS',message:'الحالة المسجلة: '+STATUS[from],orderId,status:from})
 if(Array.isArray(input.messages)&&input.messages.some(m=>m&&m.shopCompleted===true))out.findings.push({code:'SHOP_LIKE_NOT_DELIVERY',message:'لايك المحل يعني الشغل اتعمل فقط؛ لا يثبت التسليم أو الدفع.'})
 if(['INSPECT','REVIEW',''].includes(kind))return out
 if(['STATUS','STATUS_REPLY','CHECK_STATUS','REPLY'].includes(kind))return add(out,'draft_status_reply',orderId,{text:'الأوردر رقم '+orderId+' حالته المسجلة: '+STATUS[from]+'.',source:'TrendOS',observedStatus:from,requiresOwnerApproval:true,preconditions:{orderId,verifiedSnapshot:true,unchangedStatus:from}})
 if(!['TRANSITION','STATUS_CHANGE','MOVE_STATUS','SET_STATUS','UPDATE_STATUS','ARCHIVE'].includes(kind))return hold(out,'UNKNOWN_OPERATION','العملية غير مدعومة في النسخة التجريبية.')
 const to=canonical(kind==='ARCHIVE'?'ARCHIVED':op.targetStatus)
 if(!to)return hold(out,'UNKNOWN_TARGET','حالة النقل المطلوبة غير محددة.')
 if(from===to){out.findings.push({code:'ALREADY_IN_STATUS',message:'الأوردر موجود بالفعل في الحالة المطلوبة؛ مفيش تغيير.'});return out}
 if(!TRANSITIONS[from]?.includes(to))return hold(out,'ILLEGAL_TRANSITION','لا يمكن النقل من '+STATUS[from]+' إلى '+STATUS[to]+'.')
 if(to==='READY_PRINT'&&!printGate(o,input.assets))return hold(out,'CURRENT_APPROVAL_REQUIRED','لازم البروفة الحالية المعتمدة وهاش ملف الطباعة المطابق، أو أصل جاهز مؤكد بلا تصميم.')
 if(to==='AWAITING_APPROVAL'&&(!o.proof||!hash(o.proof.hash)||!hash(o.proof.printHash)||!providerId(o.proof.messageId)||o.proof.verifiedTransport!==true))return hold(out,'PROOF_SEND_NOT_VERIFIED','البروفة الحالية لازم تكون اتبعتت واتأكد إرسالها قبل تغيير الحالة.')
 if(to==='IN_PRODUCTION'&&(!printGate(o,input.assets)||!evidence(op,['PRINT_STARTED','PRODUCTION_STARTED'],orderId)))return hold(out,'PRODUCTION_EVIDENCE_REQUIRED','لازم ملف معتمد ودليل تشغيل موثق؛ لا يبدأ المكن من اقتراح الوكيل.')
 if(to==='PRINTED'&&!evidence(op,['PRINT_COMPLETED'],orderId))return hold(out,'PRINT_COMPLETION_REQUIRED','مطلوب تسجيل انتهاء الطباعة من مصدر موثق.')
 if(to==='READY_PICKUP'&&!evidence(op,['PACKED_READY','READY_FOR_PICKUP'],orderId))return hold(out,'PICKUP_READINESS_REQUIRED','تأكد من اكتمال التجهيز والاستلام؛ انتهاء التصميم أو الطباعة مش كفاية.')
 if(to==='DELIVERED'&&!evidence(op,['DELIVERY_CONFIRMED','PICKUP_CONFIRMED'],orderId))return hold(out,'DELIVERY_REQUIRED','اللايك أو اعتماد العميل مش دليل تسليم؛ مطلوب تأكيد التسليم الموثق.')
 if(to==='CANCELLED'&&!evidence(op,['CANCELLATION_CONFIRMED'],orderId))return hold(out,'CANCELLATION_REQUIRED','يلزم إلغاء الطلب بشكل موثق.')
 return add(out,'propose_status_transition',orderId,{from,to,requiresOwnerApproval:true,preconditions:{verifiedSnapshot:true,expectedCurrentStatus:from,expectedRevision:o.revision??null,expectedProofVersion:o.version??null,expectedOrderId:orderId},evidenceId:op.evidence?.id??null})
}
module.exports={run,STATUS,canonical,printGate}
