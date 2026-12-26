'use strict'
const $=id=>document.getElementById(id),local=chrome.storage.local,url='https://web.whatsapp.com/*'
let enabled=false,epoch=0,running=false,db
const state=t=>$('state').textContent=t
const day=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Cairo'})
function store(mode,fn){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('jobs',mode)
  const request=fn(tx.objectStore('jobs'))
  tx.oncomplete=()=>resolve(request.result)
  tx.onabort=()=>reject(tx.error)
 })
}
const save=job=>store('readwrite',s=>s.put(job))
const list=()=>store('readonly',s=>s.getAll())
async function run(tabId,func,...args){
 const [response]=await chrome.scripting.executeScript({target:{tabId},func,args})
 if(!response?.result)throw Error('تعذر التحقق من واتساب أو الإجراء. راجع الشات.')
 return response.result
}
function frameFor(parent,hidden=false){
 return new Promise((resolve,reject)=>{
  const frame=document.createElement('iframe')
  frame.hidden=hidden;frame.src='print.html?intake=1'
  frame.onload=()=>resolve(frame)
  frame.onerror=()=>reject(Error('تعذر تحميل المصمم'))
  parent.append(frame)
 })
}
function addCard(job){
 const article=document.createElement('article')
 const line=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;article.append(n);return n}
 line('h3',job.title+' • '+job.service.label)
 line('small',new Date(job.time).toLocaleString('ar-EG')+' • '+job.rows.length+' رسالة • '+job.status)
 line('p',[...new Set(job.service.tags)].join(' | '))
 for(const src of job.proofs||[]){const img=new Image();img.src=src;article.append(img)}
 if(job.service.reply){
  line('p',job.service.reply)
  line('button','نسخ الرد').onclick=()=>navigator.clipboard.writeText(job.service.reply)
 }
 line('small',job.sent||'لم يتم الإرسال تلقائيًا')
 const order=line('input','');order.placeholder='رقم أوردر المنصة';order.dir='ltr'
 const open=line('button','ربط ومراجعة الطلب')
 open.onclick=async()=>{
  if(!/^\d{1,12}(-\d+)?$/.test(order.value))return state('اكتب رقم الأوردر الصحيح في البطاقة.')
  if(!confirm('تأكدت من ربط شات «'+job.title+'» بالأوردر '+order.value+'؟'))return
  open.disabled=true;order.readOnly=true
  const frame=await frameFor(article)
  frame.contentWindow.reviewIncoming(job,order.value)
 }
 const remove=line('button','حذف من الجهاز');remove.className='remove'
 remove.onclick=async()=>{
  if(!confirm('حذف هذه الدفعة المحلية وإغلاق مسوداتها؟'))return
  await store('readwrite',s=>s.delete(job.id));article.remove()
 }
 $('queue').prepend(article)
}
function propose(rows){
 const parts=pieces(rows),items=[]
 // Keep ambiguous or cancelled orders out of automatic mockups entirely.
 if(rows.some(r=>r.review||r.voice||r.missing||r.fallback)||rows.some(r=>/إلغاء|الغاء|الغي|مش عاوز|مش عايز|متبعتش|وقف الطلب/.test(r.text)))return {items,timing:'',review:'مراجعة الطلب قبل التصميم'}
 for(const [i,p] of parts.entries()){
  if(!p.text||p.review||p.voiceOnly||p.missing)continue
  const [product,size]=classify(p.text).split(' • ')
  if(!['مج','تابلوه','صور'].includes(product)||!size||!agentPrintSize(size)||referenceRequest(p.text)||/صور شخصي|باسبور|جواز سفر|خلفي[هة] بيضا|خلفي[هة] بيض[أا]ء|تفريغ الخلفي[هة]|إزال[هة] الخلفي[هة]|حذف الخلفي[هة]/.test(p.text))continue
  const printIds=parts.flatMap((r,j)=>r.index===p.index&&r.images.length?[j+1]:[])
  if(!printIds.length&&rows.length===2&&rows.filter(r=>r.text).length===1){
   const j=parts.findIndex(r=>r.images.length&&!r.review)
   if(j>=0&&parts.filter(r=>r.images.length).length===1)printIds.push(j+1)
  }
  if(!printIds.length||printIds.length>9)continue
  items.push({product,size,caption:agentCaption(p.text),textIds:[i+1],printIds,referenceIds:[],assetIds:[],missing:'راجع الأصل والجودة والعبارة',instructions:'مسودة محلية من صورة ونص بنفس الرسالة'})
 }
 return {items,timing:'',review:'مراجعة مسودة محلية'}
}
async function build(job,config,alive){
 const parts=pieces(job.rows)
 job.plan=job.service.product&&!job.rows.some(r=>r.missing||r.voice||r.review)?propose(job.rows):{items:[]}
 job.status='فرز محلي'
 const usage=(await local.get('usage')).usage||{}
 const used=usage.day===day()?usage.used:0
 if(config.ai&&job.service.ai&&used<config.limit&&parts.length<=80&&parts.every(p=>p.text||p.images.length)){
  try{
   const data=[]
   for(const [i,p] of parts.entries()){
    const entry={id:i+1,group:p.index+1}
    if(p.images.length){
     const im=new Image();im.src=p.images[0].src;await im.decode()
     const cv=document.createElement('canvas'),k=Math.min(1,512/Math.max(im.width,im.height))
     cv.width=Math.round(im.width*k);cv.height=Math.round(im.height*k)
     cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height)
     entry.image=cv.toDataURL('image/jpeg',.76)
    }else entry.text=p.text.replace(/\b01[0125]\d{8}\b/g,'[هاتف]')
    data.push(entry)
   }
   if(!alive())return
   await local.set({usage:{day:day(),used:used+1}})
   if(!alive())return
   const result=await chrome.runtime.sendNativeMessage('com.trendmall.print',{action:'analyze',parts:data})
   if(!result?.ok||!result.plan?.items?.length)throw Error()
   job.plan=result.plan;job.status='تحليل AI'
  }catch{job.status='تعذر التحليل • فرز محلي بدون إعادة المحاولة'}
 }
 job.proofs=[]
 for(const item of job.plan.items.slice(0,5)){
  if(!alive())break
  let frame
  try{
   frame=await frameFor(document.body,true)
   const proof=await frame.contentWindow.incomingPreview(parts,item)
   if(proof)job.proofs.push(proof)
  }catch{}finally{frame?.remove()}
 }
 job.status+=job.proofs.length?' • بروفات للمراجعة '+job.proofs.length:' • يحتاج مراجعة'
}
async function capture(tabId,chat,ids,config,alive){
 const data=await run(tabId,snapshot,{peer:chat.peer,title:chat.title,ids})
 if(data.code!=='OK'||!alive())throw Error('لم يكتمل تحميل الرسائل. راجع المحادثة.')
 const incoming=data.rows.map(cleanSnapshotRow)
 const previous=(await list()).filter(j=>j.peer===chat.peer).sort((a,b)=>b.time-a.time)[0]
 const merged=followup(previous,incoming,chat.peer,Date.now())
 const rows=merged||incoming
 const job={id:ids.at(-1),tail:ids.at(-1),peer:chat.peer,title:chat.title,tabId,rows,time:Date.now(),service:servicePlan(rows,chat.peer),status:'بانتظار المراجعة'}
 if(merged){
  job.service.auto=false;job.service.ai=false
  job.service.label='اقتراح ربط مقاس بالطلب السابق • راجع الربط'
 }
 if(await store('readonly',s=>s.get(job.id))){await local.set({cursor:{peer:chat.peer,tail:job.tail}});return}
 await save(job)
 await local.set({cursor:{peer:chat.peer,tail:job.tail}})
 await local.remove('pending')
 if(config.reply&&job.service.auto&&alive()){
  const key='receipt:'+chat.peer,last=(await local.get(key))[key]||0
  if(Date.now()-last>86400000){
   await local.set({[key]:Date.now()})
   job.sent='راجع واتساب قبل إرسال أي رد إضافي'
   await save(job)
   if(alive())try{
    await run(tabId,sendReceipt,job.peer,job.tail,job.title,job.service.reply)
    job.sent='تم الضغط على إرسال الرد • تحقق من واتساب'
   }catch{job.sent='تعذر تأكيد الرد. راجع مسودة واتساب قبل أي إرسال.'}
  }
 }
 await build(job,config,alive)
 await save(job);addCard(job)
}
let observed=null
async function scan(token){
 const alive=()=>enabled&&epoch===token
 const {config,cursor,pending,usage}=await local.get(['config','cursor','pending','usage'])
 if(!alive()||!config)return
 $('cost').textContent='محاولات AI اليوم '+(usage?.day===day()?usage.used:0)+' • '+(config.ai?'الحد '+config.limit:'محلي فقط')+' • '+(config.reply?'ردود محدودة مفعّلة':'الرد التلقائي متوقف')
 const tabs=await chrome.tabs.query({url})
 if(tabs.length!==1)return state('افتح تبويب واتساب ويب واحد في هذا المتصفح.')
 const tabId=tabs[0].id
 const view=await run(tabId,inspectInbox,'pick')
 if(!alive())return
 if(view.error)return state('راجع تسجيل الدخول في واتساب ويب.')
 if(view.blocked)return state('انتظار انتهاء الكتابة أو إغلاق المعاينة في واتساب.')
 const chat=view.chat,tail=chat?.keys.at(-1)
 if(pending&&(!chat||chat.title!==pending.title)){
  if(Date.now()-pending.time<25000)return state('انتظار تحميل المحادثة…')
  await local.remove('pending')
  return state('لم يكتمل فتح الشات. راجع الوارد يدويًا.')
 }
 if(chat){
  let ids=[]
  if(pending){
   ids=nextIncoming(chat,null,pending.n,pending.first)
   if(ids?.length&&!pending.first)await local.set({pending:{...pending,first:ids[0]}})
  }
  else if(cursor?.peer===chat.peer&&cursor.tail!==tail)ids=nextIncoming(chat,cursor.tail)
  if(!ids){
   await local.set({cursor:{peer:chat.peer,tail}});await local.remove('pending')
   observed=null;return state('تغير ترتيب الرسائل أو فقدنا نقطة البداية. راجع آخر رسائل الشات يدويًا.')
  }
  if(ids.length){
   const signature=JSON.stringify(ids)
   if(observed?.signature!==signature)observed={signature,since:Date.now()}
   if(Date.now()-observed.since<30000)return state('تجميع '+ids.length+' رسالة من «'+chat.title+'» حتى يهدأ الشات…')
   if((await store('readonly',s=>s.count()))>=50)return state('القائمة ممتلئة. احذف الدفعات التي تم حفظها.')
   state('تحضير طلب من «'+chat.title+'»…')
   await capture(tabId,chat,ids,config,alive)
   await local.remove('pending');observed=null
   if(alive())state('تم تجهيز الدفعة. المراقبة مستمرة.')
   return
  }
  if(!cursor||cursor.peer!==chat.peer||cursor.tail!==tail)await local.set({cursor:{peer:chat.peer,tail}})
 }
 observed=null
 if(!view.pick||!alive())return state('المراقبة شغالة • آخر فحص '+new Date().toLocaleTimeString('ar-EG'))
 if((await store('readonly',s=>s.count()))>=50)return state('قائمة التحضير ممتلئة، راجع الدفعات.')
 const request={...view.pick,time:Date.now(),tail}
 await local.set({pending:request})
 if(!alive())return
 const result=await run(tabId,inspectInbox,'open',request)
 if(!result.opened)await local.remove('pending')
 else state('فتح محادثة غير مقروءة…')
}
async function tick(){
 if(running||!enabled||!db)return
 running=true
 const token=epoch
 try{await navigator.locks.request('trend-inbox-scan',{ifAvailable:true},async lock=>{
  if(lock)await scan(token)
  else state('الوكيل شغال في تبويب آخر.')
 })}catch(e){if(enabled)state('تعذر الفحص، راجع واتساب والصلاحيات والمساحة. '+e.message)}
 finally{running=false}
}
function controls(on){
 enabled=on;epoch++;observed=null
 for(const id of ['start','ai','limit','replyAuto'])$(id).disabled=on
 $('stop').disabled=$('tick').disabled=!on
 if(!on)state('متوقف. الدفعات المحفوظة موجودة على الجهاز.')
}
async function init(){
 db=await new Promise((resolve,reject)=>{
  const req=indexedDB.open('trend-inbox-v1',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('jobs',{keyPath:'id'})
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)
 })
 const {agentOn,config}=await local.get(['agentOn','config'])
 if(config){$('ai').checked=config.ai;$('limit').value=config.limit;$('replyAuto').checked=config.reply}
 controls(!!agentOn)
 for(const job of (await list()).sort((a,b)=>a.time-b.time))addCard(job)
 $('start').onclick=async()=>{
  const config={ai:$('ai').checked,reply:$('replyAuto').checked,limit:Number($('limit').value)}
  if(!Number.isInteger(config.limit)||config.limit<1||config.limit>100)return state('الحد بين ١ و١٠٠.')
  if(!confirm('تشغيل مستمر على رقم العمل فقط؟ سيفتح المحادثات الظاهرة غير المقروءة ويحفظ الرسائل والصور محليًا ويستأنف مع كروم.'+(config.ai?' ستُرسل نصوص دفعات الطباعة وصورها المصغرة إلى OpenAI تلقائيًا بتكلفة حتى '+config.limit+' محاولة يوميًا.':'')+(config.reply?' سيُرسل ردًا فعليًا للعميل بدون مراجعة في الحالات المحددة.':'')))return
  if(!await chrome.permissions.request({origins:[url]}))return state('لم تُمنح صلاحية واتساب.')
  await local.remove(['cursor','pending'])
  await local.set({config,agentOn:true})
 }
 $('stop').onclick=async()=>{controls(false);await local.set({agentOn:false})}
 $('tick').onclick=tick
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&changes.agentOn){controls(!!changes.agentOn.newValue);tick()}
 })
 chrome.runtime.onMessage.addListener(msg=>{if(msg?.wakeTrend)tick()})
 setInterval(tick,6000);tick()
}
init().catch(()=>state('تعذر فتح التخزين المحلي. راجع مساحة الجهاز.'))

