'use strict'
const {classify}=require('../extension/items.js')
const sizes=new Set(['21x9','20x9','4x6','7x10','10x15','15x21','20x30','30x40','40x50','50x60','50x70','60x90'])
const hold=reason=>({state:'HOLD',reason})
const wait=(reason,expected,reply)=>({state:'WAIT_DETAILS',reason,plan:{expected,suggestedReply:reply}})
function prepareInbox(job){
 const events=job.events
 if(!events.length||events.some(e=>e.needsReview||e.replyTo||!['text','image','document'].includes(e.type)))return hold('رسالة صوتية أو مرفق أو رد يحتاج مراجعة')
 const text=events.map(e=>e.text||'').join('\n').trim()
 if(/إلغاء|الغاء|الغيه|الغي|وقف الطلب|مش عاوز|مش عايز|متبعتش|تعديل|غير الاسم|بدل الاسم|شكوى|بكام|سعر|فلوس|عربون|استلام|تسليم|موعد|خصم|تحويل|دفع|[؟?]/.test(text))return hold('تعديل أو استفسار أو قرار حساس؛ لا رد تلقائي')
 if(/dtf|هود[ىي]|تيشرت|ليزر|حفر|تطريز|فيكتور|ستيكر|شهاد[هة]|كارت/i.test(text))return hold('منتج يحتاج مصمم متخصص؛ لا توليد تلقائي من محرك الصور الحالي')
 const [product,size]=classify(text).split(' • ')
 if(!['مج','تابلوه','صور','بصمة'].includes(product))return hold('المنتج غير واضح أو الطلب يحتوي بنودًا متعددة')
 if(size==='المقاس ناقص')return wait('ناقص المقاس','size','ممكن توضح العرض والطول بالسنتيمتر؟')
 if(!sizes.has(size))return hold('المقاس غير مدعوم أو غير محدد بوضوح')
 const media=events.filter(e=>e.mediaId)
 if(!media.length&&product!=='بصمة'&&!/بدون صور|من غير صور|كتابة فقط/.test(text))return wait('ناقص صورة التنفيذ','image','ممكن تبعت الصورة الأصلية بجودتها الكاملة؟')
 if(media.length>12)return hold('عدد المرفقات يحتاج تقسيم ومراجعة')
 // Do not pretend to know asset roles from a filename or media ID. The future
 // authorized media downloader/vision/renderer consumes these exact references.
 return {state:'DESIGN_PENDING',reason:'تم فهم المنتج والمقاس؛ في انتظار محرك التصميم والأصول',
  plan:{product,size,sourceEventIds:events.map(e=>e.id),media:media.map(e=>({messageId:e.id,mediaId:e.mediaId,role:'UNRESOLVED'})),
   notes:text,requiresIdentityPreservation:true,requiresAssetReview:true}}
}
function startLocalWorker(queue,{prepare=prepareInbox,intervalMs=1000,onResult=()=>{}}={}){
 let stopped=false,running=false
 async function tick(){
  if(stopped||running)return
  running=true
  try{const result=await queue.processNext(prepare);if(result)onResult(result)}finally{running=false}
 }
 const timer=setInterval(()=>tick().catch(()=>{}),intervalMs)
 tick().catch(()=>{})
 return {tick,stop(){stopped=true;clearInterval(timer)}}
}
module.exports={prepareInbox,startLocalWorker}
