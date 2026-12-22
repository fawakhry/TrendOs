'use strict'
function analysisReset(){
 $('analysis').hidden=true
 $('proposals').replaceChildren()
 $('feedback').textContent=''
}
function analysisReady(){
 analysisReset()
 if(!batch)return
 const ids=batch.rows.map(r=>r.index+1)
 $('analysis').hidden=false
 $('first').value=Math.min(...ids)
 $('last').value=Math.max(...ids)
 $('last').max=$('first').max=Math.max(...ids)
 $('include').checked=false
}
function availableParts(current,start,end){
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<1||end<start)throw Error('range')
 const all=current.rows.map((r,i)=>({r,i})).filter(({r})=>!r.used&&r.index+1>=start&&r.index+1<=end&&(r.text||r.images.length))
 if(!all.length||all.length>80)throw Error('range')
 return all
}
async function smallImage(src){
 const im=new Image();im.src=src;await im.decode()
 const k=Math.min(1,512/Math.max(im.naturalWidth,im.naturalHeight))
 const el=document.createElement('canvas')
 el.width=Math.max(1,Math.round(im.naturalWidth*k));el.height=Math.max(1,Math.round(im.naturalHeight*k))
 const ctx=el.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,el.width,el.height)
 ctx.drawImage(im,0,0,el.width,el.height)
 return el.toDataURL('image/jpeg',.76)
}
const reasons={range:'اختار نطاق فيه من ١ إلى ٨٠ جزءًا غير مربوط.',key:'الربط غير مكتمل. راجع ملف TrendPrint-LINK.json وجهاز التثبيت.',quota:'راجع رصيد مشروع OpenAI.',http429:'راجع حدود الاستخدام أو الرصيد.',http401:'تعذر التحقق من المفتاح.',http403:'راجع صلاحيات مشروع OpenAI.',network:'تعذر الاتصال. راجع الإنترنت قبل إعادة المحاولة.',bridge:'شغّل Setup.cmd من المجلد الكامل وتحقق من تثبيت الإضافة في Chrome.',limit:'قلل عدد الصور أو الرسائل.',mapping:'ربط غير واضح بين البيانات والصور. جرّب نطاقًا أصغر.',format:'لم تكتمل قراءة النتائج. راجع الأجزاء يدويًا.',incomplete:'النتيجة غير مكتملة، قلّل النطاق.'}
function line(parent,tag,text){
 const n=document.createElement(tag);n.textContent=text;parent.append(n);return n
}
function present(plan,current,allowed){
 const out=$('proposals');out.replaceChildren()
 if(plan.timing)line(out,'p','الموعد المطلوب • '+plan.timing)
 if(plan.review)line(out,'p','ملاحظات للمراجعة • '+plan.review)
 const assigned=new Set()
 for(const item of plan.items){
  const ids=[...item.textIds,...item.printIds,...item.referenceIds]
  if(ids.some(id=>!allowed.has(id)))continue
  ids.forEach(id=>assigned.add(id))
  const card=document.createElement('article')
  line(card,'strong',item.product+'  •  '+(item.size||'المقاس غير محدد'))
  line(card,'p','العبارة المقترحة • '+(item.caption||'لا توجد عبارة مؤكدة'))
  if(item.instructions)line(card,'p','التنفيذ • '+item.instructions)
  if(item.missing)line(card,'p','استكمل قبل الطباعة • '+item.missing).style.color='#a74710'
  for(const id of ids){
   const r=current.rows[id-1]
   const p=line(card,'div','رسالة '+(r.index+1)+' • '+(r.images.length?(item.printIds.includes(id)?'طباعة':'مرجع'):r.text)+(r.review?' • راجع المرسل':''))
   if(r.images.length){const im=new Image();im.src=r.images[0].src;im.style='max-width:120px;max-height:95px;display:block';p.append(im)}
  }
  const button=line(card,'button','إنشاء مسودة بعد المراجعة')
  button.onclick=()=>{
   if(current!==batch||linked!==$('job').value)return say('أعد التحليل بعد تغيير الطلب')
   const entries=ids.map(id=>current.rows[id-1])
   if(entries.some(r=>r.used&&r.images.length))return say('الصورة مرتبطة ببند بالفعل.')
   if(!confirm('هل راجعت المرسل والطلب '+linked+' وأدوار الصور لهذا البند؟ ستُنشأ مسودة '+item.product+' فقط.'))return
   const picks=entries.filter(r=>!r.used)
   const imgs=item.printIds.map(id=>current.rows[id-1].images[0])
   const refs=item.referenceIds.map(id=>current.rows[id-1].images[0])
   const notes=item.textIds.map(id=>current.rows[id-1].text).join('\n')
   createItem(item.product,notes,imgs,refs,picks.map(r=>r.box),picks,item)
   button.disabled=true;button.textContent='تم إنشاء المسودة'
  }
  out.append(card)
 }
 const remaining=[...new Set([...allowed].filter(id=>!assigned.has(id)).map(id=>current.rows[id-1].index+1))]
 if(remaining.length)line(out,'p','أجزاء غير مربوطة من الرسائل '+remaining.join('، ')+' • راجعها في القائمة.')
}
$('analyze').onclick=async()=>{
 if(busy||!batch||linked!==$('job').value)return
 const current=batch,sendImages=$('include').checked
 const feedback=$('feedback')
 try{
  let candidates=availableParts(current,Number($('first').value),Number($('last').value))
  const pics=candidates.filter(({r})=>r.images.length).length
  candidates=candidates.filter(({r})=>sendImages||!r.images.length)
  if(!candidates.some(({r})=>r.text))return feedback.textContent='حدد نطاقًا يشمل تعليمات مكتوبة.'
  if(sendImages&&pics>12)throw Error('limit')
  if(!confirm('تأكد إن النطاق يخص الطلب الحالي فقط. سيتم إرسال نصوص النطاق بما فيها الأجزاء غير مؤكدة المرسل و'+(sendImages?pics:0)+' صورة مصغرة إلى OpenAI بتكلفة من حسابك. استبعد البيانات الخاصة غير اللازمة. متابعة؟'))return
  busy=true;$('analyze').disabled=true;$('proposals').replaceChildren()
  feedback.textContent='جارٍ التحليل…'
  const parts=[]
  for(const {r,i} of candidates){
   const data={id:i+1,group:r.index+1}
   if(r.images.length)data.image=await smallImage(r.images[0].src)
   else data.text=r.text.replace(/\b01[0125]\d{8}\b/g,'[هاتف]')
   parts.push(data)
  }
  if(batch!==current)return
  const result=await chrome.runtime.sendNativeMessage('com.trendmall.print',{action:'analyze',parts}).catch(()=>{throw Error('bridge')})
  if(batch!==current)return
  if(!result?.ok)throw Error(result?.error||'bridge')
  present(result.plan,current,new Set(parts.map(p=>p.id)))
  feedback.textContent='بنود مقترحة: '+result.plan.items.length+(sendImages?' • راجع أدوار الصور':' • تحليل نصي فقط، ضم صور التنفيذ يدويًا.')
 }catch(e){if(batch===current)feedback.textContent=reasons[e.message]||'تعذر التحليل. استخدم الفرز اليدوي.'}
 finally{busy=false;$('analyze').disabled=false}
}
