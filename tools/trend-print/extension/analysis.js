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
// All matching happens locally against the current snapshot, never against a name.
function attachmentHint(r,items,rows){
 const same=items.filter(it=>it.textIds.some(id=>rows[id-1].index===r.index))
 if(same.length===1)return {item:same[0],why:'نفس رسالة الطلب'}
 if(same.length||!r.images.length)return null
 const adjacent=items.filter(it=>it.textIds.some(id=>rows[id-1].index===r.index-1))
 if(adjacent.length!==1)return null
 const item=adjacent[0]
 const notes=item.textIds.map(id=>rows[id-1].text).join('\n')
 if(!/بصم[ةه]/.test(item.product+' '+notes))return null
 if(!/(?:^|\s)[ء-ي]\s+[ء-ي](?:\s|$)|حرفين|حروف|مونوجرام/.test(notes))return null
 return {item,why:'الصورة بعد طلب بصمة فيه حروف. راجع هل دي الحروف المطلوبة'}
}
function checkArtworkText(item){
 if(/بصم[هة]/.test(item.product)&&/(?:^|\s)(?:كبير[ةه]?|صغير[ةه]?|وفوق|وتحت|بخط|فوقها|تحتها)(?=\s|$)/.test(item.caption)){
  item.instructions+=' • راجع ترتيب الأسماء من الرسالة. النص المختلط بالتعليمات: '+item.caption
  item.caption=''
  item.missing+=' اكتب النص النهائي وحده بعد مراجعة الأسماء والتواريخ.'
 }
}
function previewPart(where,r){
 if(r.images.length){
  const im=new Image();im.src=r.images[0].src;im.alt='مرفق الرسالة '+(r.index+1)
  im.style='max-width:185px;max-height:165px;display:block;margin:8px 0'
  where.append(im)
 }
}
function reviewExtras(out,items,current,scope,assigned,redraw){
 const left=[...scope].filter(id=>!assigned.has(id)&&!current.rows[id-1].used)
 if(!left.length)return
 const panel=document.createElement('article')
 const primary=left.filter(id=>{const r=current.rows[id-1];return r.images.length||r.missing})
 const secondary=left.filter(id=>!primary.includes(id))
 const more=document.createElement('details')
 const voiceCount=secondary.filter(id=>current.rows[id-1].voiceOnly).length
 line(more,'summary','رسائل أخرى ومتابعة ('+secondary.length+')'+(voiceCount?' • منها '+voiceCount+' صوتية لم تُفرّغ':''))

 panel.style='border:2px solid #ca8a04;background:#fffbeb'
 line(panel,'strong','راجع الأجزاء غير المربوطة ('+left.length+')')
 line(panel,'p','اختار البند ودور الصورة أو استبعدها من التحليل الحالي. عنصر التصميم محفوظ مع المسودة ولا يدخل شبكة الصور.')
 const count=line(panel,'p','')
 const pending=new Set()
 const update=()=>{count.textContent=pending.size?'صور تحتاج قرار قبل فتح المسودات: '+pending.size:'تمت مراجعة الصور المتاحة'}
 for(const id of [...primary,...secondary]){
  const r=current.rows[id-1],image=!!r.images.length
  if(r.voiceOnly){line(more,'p','رسالة '+(r.index+1)+' • تسجيل صوتي، راجعه في واتساب.');continue}
  const row=line(image||r.missing?panel:more,'div','رسالة '+(r.index+1)+(r.review?' • تأكد من المرسل':'')+(r.text?' • '+r.text:'')+(r.missing?' • مرفق ناقص، راجع الأصل في واتساب':''))
  previewPart(row,r)
  if(image||r.missing)pending.add(id)
  if(r.missing&&!image)line(row,'p','الصورة غير متاحة، استبعد هذا الجزء بعد المراجعة وأضف الملف الأصلي يدويًا.')
  const suggestion=image?attachmentHint(r,items,current.rows):null
  if(suggestion)line(row,'p','اقتراح • '+suggestion.item.product+' — '+suggestion.why)
  const choice=document.createElement('select')
  const option=(value,text)=>{const opt=line(choice,'option',text);opt.value=value}
  option('','اختر الربط')
  items.forEach((it,i)=>{
   if(it.done)return
   const name=(i+1)+' • '+it.product+' '+it.size+' — '
   if(image){
    option(i+':asset',name+'عنصر تصميم (حروف أو شعار)')
    option(i+':ref',name+'مرجع شكل')
    option(i+':print',name+'صورة للطباعة')
   }else option(i+':note',name+'تعليمات إضافية')
  })
  option('skip','خارج الطلب أو للمتابعة فقط')
  const isBoard=suggestion&&/بصم[هة]/.test(suggestion.item.product)
  const sameMessage=suggestion&&suggestion.item.textIds.some(n=>current.rows[n-1].index===r.index)
  choice.value=isBoard&&!sameMessage?items.indexOf(suggestion.item)+':asset':''
  row.append(choice)
  const apply=line(row,'button',choice.value.endsWith(':asset')?'تأكيد ربط الحروف بالبصمة':'تأكيد الاختيار')
  choice.onchange=()=>{apply.textContent='تأكيد الاختيار'}
  apply.onclick=()=>{
   if(batch!==current||r.used||linked!==$('job').value)return say('راجع الطلب الحالي.')
   if(!choice.value)return say('اختر البند ودور المرفق.')
   if(choice.value==='skip'){
    if(!confirm('استبعاد الجزء من التحليل فقط؟ سيظل في قائمة الرسائل.'))return
    choice.disabled=true;apply.disabled=true;apply.textContent='مستبعد من هذا التحليل'
    pending.delete(id);update();return
   }
   const [idx,role]=choice.value.split(':'),item=items[Number(idx)]
   if(!item||item.done)return say('اختار بندًا لم يتم فتحه بعد.')
   if(role==='asset'&&item.assetIds.length)return say('فيه رسم مرتبط بالفعل. راجع الرسم داخل البند.')
   if(role==='print'&&item.printIds.length>=9)return say('الحد ٩ صور للطباعة.')
   const field={asset:'assetIds',ref:'referenceIds',print:'printIds',note:'noteIds'}[role]
   item[field].push(id)
   pending.delete(id);update()
   choice.disabled=true;apply.disabled=true;apply.textContent='تم الربط • '+item.product
   redraw(item)
   const undo=line(row,'button','تغيير الربط')
   undo.onclick=()=>{
    if(item.done)return say('المسودة اتفتحت بالفعل.')
    item[field]=item[field].filter(n=>n!==id)
    if(image||r.missing)pending.add(id)
    update();choice.disabled=false;apply.disabled=false;apply.textContent='تأكيد الاختيار';undo.remove();redraw(item)
   }
  }
 }
 if(secondary.length)panel.append(more)
 update();out.append(panel)
 return pending
}
function present(plan,current,allowed,scope=allowed,fast=false){
 const out=$('proposals');out.replaceChildren()
 if(plan.timing)line(out,'p','الموعد المطلوب • '+plan.timing)
 if(plan.review)line(out,'p','ملاحظات للمراجعة • '+plan.review)
 const assigned=new Set(),cards=new Map()
 const items=plan.items.filter(it=>[...it.textIds,...it.printIds,...it.referenceIds,...(it.assetIds||[])].every(id=>allowed.has(id))).map(it=>({...it,printIds:[...it.printIds],referenceIds:[...it.referenceIds],assetIds:[...(it.assetIds||[])],noteIds:[]}))
 for(const item of items){
  checkArtworkText(item)
  for(const id of [...item.textIds,...item.printIds,...item.referenceIds,...item.assetIds])assigned.add(id)
  cards.set(item,document.createElement('article'))
 }
 const pending=reviewExtras(out,items,current,scope,assigned,draw)
 const designers=new Map()
 function draw(item){
  const card=cards.get(item);card.replaceChildren()
  const ids=[...item.textIds,...item.printIds,...item.referenceIds,...item.assetIds,...item.noteIds]
  line(card,'strong',item.product+'  •  '+(item.size||'المقاس غير محدد'))
  line(card,'p','العبارة المقترحة • '+(item.caption||'لا توجد عبارة مؤكدة'))
  if(item.design)line(card,'p',describeDesign(item.design,item.assetIds.length))
  if(item.needsReview)line(card,'strong',' • راجع الربط ثم اضغط إنشاء مسودة بعد المراجعة لهذا البند.').style.color='#a74710'
  if(item.instructions)line(card,'p','التنفيذ • '+item.instructions)
  if(item.missing)line(card,'p','استكمل قبل الطباعة • '+item.missing).style.color='#a74710'
  for(const id of ids){
   const r=current.rows[id-1]
   const role=item.assetIds.includes(id)?'رسم الحروف للبصمة':item.printIds.includes(id)?'طباعة':'مرجع'
   const p=line(card,'div','رسالة '+(r.index+1)+' • '+(r.images.length?role:r.text)+(r.review?' • راجع المرسل':''))
   previewPart(p,r)
  }
  const button=line(card,'button','إنشاء مسودة بعد المراجعة')
  function build(automatic=false){
   if(current!==batch||linked!==$('job').value)return say('أعد التحليل بعد تغيير الطلب')
   if(pending?.size){out.scrollIntoView?.();return say('راجع الصور غير المربوطة أولًا.')}
   const entries=ids.map(id=>current.rows[id-1])
   if(entries.some(r=>r.used&&r.images.length))return say('الصورة مرتبطة ببند بالفعل.')
   if(!automatic&&!confirm('هل راجعت المرسل والطلب '+linked+' وأدوار الصور لهذا البند؟ ستُنشأ مسودة '+item.product+' فقط.'))return
   const picks=entries.filter(r=>!r.used)
   const photos=keys=>keys.map(id=>current.rows[id-1].images[0])
   const notes=[...item.textIds,...item.noteIds].map(id=>current.rows[id-1].text).join('\n')
   createItem(item.product,notes,photos(item.printIds),photos(item.referenceIds),picks.map(r=>r.box),picks,item,photos(item.assetIds))
   item.done=true;button.disabled=true;button.textContent='تم إنشاء المسودة'
  }
  button.onclick=()=>build()
  designers.set(item,()=>{if(!pending?.size&&!item.done&&!item.needsReview&&item.size&&(item.printIds.length||/بصم[هة]/.test(item.product))&&
    !ids.some(id=>current.rows[id-1].missing)&&!(/ليزر|حفر|تطريز|مكبس/.test(item.product)))build(true)})
 }
 for(const it of items){draw(it);out.append(cards.get(it))}
 if(fast&&items.some(it=>!it.needsReview)){
  const run=()=>{for(const build of designers.values())build()}
  if(pending?.size){
   const go=line(out,'button','صمّم البنود بعد حسم المرفقات')
   go.onclick=()=>{
    if(pending.size)return say('راجع الصور غير المربوطة أولًا.')
    run()
    $('items').scrollIntoView?.()
   }
  }else run()
 }
}
// Offline recovery can propose explicit single-product texts only. All media stays unassigned.
function localPlan(current,scope){
 const items=[]
 for(const id of scope){
  const row=current.rows[id-1]
  if(!row?.text||row.used||row.voiceOnly||row.missing)continue
  const [product,size]=classify(row.text).split(' • ')
  if(!size||!/^\d+x\d+$/.test(size)||!sizes.includes(size))continue
  const parsed=parseCaption(row.text)
  items.push({product,size,caption:product==='بصمة'?'':parsed.text||'',instructions:'اقتراح محلي من رسالة واحدة فقط',missing:'راجع أي رسائل مكملة والصور.',textIds:[id],printIds:[],referenceIds:[],needsReview:true})
 }
 return {items,review:'فرز محلي بدون تكلفة. الصور تحتاج تحديد دورها. راجع بقية الرسائل.'}
}
function localReview(current,scope){
 const plan=localPlan(current,scope)
 $('proposals').replaceChildren()
 if(!plan.items.length){
  $('feedback').textContent='لم نجد منتجًا ومقاسًا واضحين في رسالة واحدة. حدد النص والصور من القائمة فوق واضغط إنشاء بند طباعة من المحدد.'
  return
 }
 present(plan,current,scope,scope,false)
 $('feedback').textContent='اقتراحات محلية للمراجعة • '+plan.items.length+' • لم يتم طلب تحليل مدفوع جديد.'
}
$('offline').onclick=()=>{
 if(busy||!batch||linked!==$('job').value)return
 try{
  const scope=new Set(availableParts(batch,Number($('first').value),Number($('last').value)).map(({i})=>i+1))
  localReview(batch,scope)
 }catch{$('feedback').textContent='راجع نطاق الرسائل.'}
}
$('fast').onclick=()=>runPlan(true)
$('analyze').onclick=()=>runPlan(false)
async function runPlan(fast){
 if(busy||!batch||linked!==$('job').value)return
 const current=batch,sendImages=fast||$('include').checked
 const feedback=$('feedback')
 try{
  let candidates=availableParts(current,Number($('first').value),Number($('last').value))
  const scope=new Set(current.rows.flatMap((r,i)=>!r.used&&r.index+1>=Number($('first').value)&&r.index+1<=Number($('last').value)?[i+1]:[]))
  const pics=candidates.filter(({r})=>r.images.length).length
  candidates=candidates.filter(({r})=>sendImages||!r.images.length)
  if(!candidates.some(({r})=>r.text))return feedback.textContent='حدد نطاقًا يشمل تعليمات مكتوبة.'
  if(sendImages&&pics>12)throw Error('limit')
  if(!confirm((fast?'هتتجهز مسودات البروفات تلقائيًا بدون إرسال. راجع الشات «'+current.title+'» ورقم '+linked+' قبل المتابعة. ':'')+'تأكد إن النطاق يخص الطلب الحالي فقط. سيتم إرسال نصوص النطاق بما فيها الأجزاء غير مؤكدة المرسل و'+(sendImages?pics:0)+' صورة مصغرة إلى OpenAI بتكلفة من حسابك. استبعد البيانات الخاصة غير اللازمة. متابعة؟'))return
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
  if(result?.error==='mapping'||(result?.ok&&!result.plan?.items?.length)){
   localReview(current,scope)
   $('feedback').textContent='لم يرجع التحليل بنودًا قابلة للربط. '+$('feedback').textContent
   return
  }
  if(!result?.ok)throw Error(result?.error||'bridge')
  present(result.plan,current,new Set(parts.map(p=>p.id)),scope,fast)
  if(fast&&counter)$('items').scrollIntoView?.()
  feedback.textContent=(fast&&!result.plan.items.some(it=>it.design)?'حدث ملف bridge/analyze.cjs لتفعيل التصميم البصري. ':'')+'بنود مقترحة: '+result.plan.items.length+(sendImages?' • راجع أدوار الصور':' • تحليل نصي فقط، راجع المرفقات محليًا.')
 }catch(e){if(batch===current)feedback.textContent=reasons[e.message]||'تعذر التحليل. استخدم الفرز اليدوي.'}
 finally{busy=false;$('analyze').disabled=false}
}
