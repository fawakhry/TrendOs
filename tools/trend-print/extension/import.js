function displayBatch(data,id){
 batch={title:data.title,rows:pieces(data.rows)};linked=id
 if(!batch.rows.length){resetBatch();return say('WA6 — لا توجد أجزاء متاحة بعد استبعاد المحذوف.')}
 const count=data.rows.filter(r=>r.review).length
 say((count?'مراجعة المرسل مطلوبة في '+count+' رسالة. اضغط «من العميل» فقط للأجزاء اللي اتأكدت منها. ':'')+'عدد الرسائل المتاحة '+data.rows.length+' • الشات «'+data.title+'» • الطلب '+id+' • راجع الهوية واختر رسائل الطلب فقط. الصور المعروضة قد تكون مصغّرة.')
 batch.rows.forEach((r,i)=>{
 if(r.index===undefined)return
 if(r.voiceOnly){
  const info=document.createElement('p')
  info.textContent='رسالة '+(r.index+1)+' • تسجيل صوتي — اسمعه في واتساب قبل اعتماد الطلب. لم يتم تفريغه.'
  $('list').append(info);return
 }
 const line=document.createElement('div'),box=document.createElement('input')
 line.style='display:block;border-bottom:1px solid #ccd;padding:8px;white-space:pre-wrap;overflow-wrap:anywhere'
 box.type='checkbox';box.value=i;r.box=box
 box.setAttribute('aria-label','تحديد جزء من الرسالة '+(r.index+1))
 line.append(document.createTextNode('رسالة '+(r.index+1)+' | '+r.hint+' '))
 if(r.review){
  line.style.backgroundColor='#fff4ce'
  const mark=document.createElement('button')
  mark.type='button';mark.textContent='من العميل';mark.setAttribute('aria-pressed','false')
  box.disabled=true
  mark.onclick=()=>{
   if(r.used)return
   r.confirmed=!r.confirmed
   box.checked=r.confirmed
   mark.setAttribute('aria-pressed',String(r.confirmed))
   mark.textContent=r.confirmed?'✓ من العميل • إلغاء':'من العميل'
   line.style.backgroundColor=r.confirmed?'#d7f7ea':'#fff4ce'
  }
  r.mark=mark
  line.append(document.createTextNode('المرسل غير مؤكد '),mark)
 }
 if(r.images.length){
 const role=document.createElement('select')
 role.add(new Option('اختار دور الصورة',''))
 role.add(new Option('صورة للطباعة','print'))
 role.add(new Option('مرجع للتصميم فقط','ref'))
 role.add(new Option('رسم الحروف للبصمة','asset'))
 line.append(role)
 }
 line.append(box,document.createTextNode((r.stamp||'')+' '+r.text+(r.missing?' [صورة لم تُنقل، اختر الأصل يدويًا]':'')))
 for(const image of r.images){
 let thumb=new Image();thumb.src=image.src;thumb.style='max-width:120px;max-height:90px;vertical-align:middle'
 line.append(thumb,document.createTextNode(' '+image.w+' × '+image.h+' '))
 }
 $('list').append(line)
 })
 $('use').hidden=$('cancel').hidden=false
 if(typeof analysisReady==='function')analysisReady()
 $('list').scrollTop=$('list').scrollHeight
}
let counter=0
let batch,linked='',busy=false
function resetBatch(){
 if(typeof analysisReset==='function')analysisReset()
 batch=null;linked='';$('list').replaceChildren();$('use').hidden=$('cancel').hidden=true
}
function say(s){$('status').textContent=s}
$('manual').onclick=()=>{
 if(busy||counter)return
 const id=$('job').value
 if(!/^\d{1,12}(-\d+)?$/.test(id))return say('أدخل رقم الطلب أولًا.')
 const lines=$('notes').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
 if(!lines.length)return say('الصق نص الطلب في خانة الطلب أولًا.')
 resetBatch()
 displayBatch({title:'إدخال يدوي',rows:lines.map(text=>({text,images:[]}))},id)
}
$('cancel').onclick=()=>{resetBatch();say('تم إلغاء الاختيار')}
$('read').onclick=async()=>{
 if(busy)return
 if(counter)return say('لمنع خلط شاتين استخدم القائمة الحالية. افتح مصممًا جديدًا لاستيراد شات آخر.')
 resetBatch()
 const id=$('job').value
 if(!/^\d{1,12}(-\d+)?$/.test(id))return say('اكتب رقم الأوردر والبند أولاً')
 busy=true; say('جارٍ قراءة الشات…')
 try{
 const url='https://web.whatsapp.com/*'
 if(!await chrome.permissions.request({origins:[url]}))return say('لم تمنح صلاحية واتساب. يمكنك اختيار الصور يدويًا.')
 const tabs=await chrome.tabs.query({url,currentWindow:true})
 if(!tabs.length)return say('افتح واتساب ويب في نفس نافذة المصمم.')
 if(tabs.length!==1)return say('افتح تاب واتساب ويب واحدة في نفس نافذة كروم ثم أعد المحاولة.')
 const [result]=await chrome.scripting.executeScript({target:{tabId:tabs[0].id},func:snapshot})
 const data=result?.result
 if(!data?.rows?.length){
 const code=data?.code||'WA0'
 const reasons={WA0:'لم تصل نتيجة من واتساب',WA1:'تعذر تحديد لوحة المحادثة',WA2:'لم يظهر هيكل الرسائل في لوحة المحادثة',WA3:'ظهرت عناصر غير محددة المرسل دون محتوى مقروء',WA4:'ظهرت رسائل صادرة فقط',WA5:'ظهر الوارد دون نص أو صور قابلة للقراءة'}
 return say(code+' — '+reasons[code]+'. اعرض رسائل الطلب في واتساب وأعد المحاولة أو الصق النص واضغط تقسيم النص الملصوق.')
 }
 if(id!==$('job').value)return say('اتغير رقم الطلب، أعد الاستيراد')
 if(!data.title){
 const verified=prompt('تعذر قراءة اسم الشات. راجع التبويب واكتب اسم الشات بنفسك أو ألغِ.')
 if(!verified?.trim())return say('لم يتم الاستيراد. راجع الشات أولًا.')
 data.title=verified.trim()+' (تسمية يدوية)'
 }
 data.rows=data.rows.map(cleanSnapshotRow)
 displayBatch(data,id)
 if(batch&&/^false_\d+@(?:c\.us|s\.whatsapp\.net|lid)_/.test(data.anchor)&&!data.title.includes('تسمية يدوية')){
  batch.target={tabId:tabs[0].id,anchor:data.anchor,title:data.title,order:id}
 }
 }catch{resetBatch();say('WA7 — تعذر تنفيذ القراءة. راجع الصلاحية أو استخدم الاختيار اليدوي.')}
 finally{busy=false}
}
function markLinked(key,boxes,chosen){
 chosen.forEach(r=>{r.used=true;if(r.mark){r.mark.disabled=true;r.mark.textContent='تم الربط'}})
 boxes.forEach(box=>{box.checked=false;box.disabled=true;const role=box.parentElement.querySelector('select');if(role)role.disabled=true;box.parentElement.append(document.createTextNode(' ← '+key))})
}
function transferPhotos(input,imgs,append){
 const dt=new DataTransfer()
 if(append)for(const file of input.files)dt.items.add(file)
 imgs.forEach(({src},i)=>{
  const bytes=Uint8Array.from(atob(src.split(',')[1]),ch=>ch.charCodeAt(0))
  dt.items.add(new File([bytes],'photo-'+(dt.files.length+1)+'.png',{type:'image/png'}))
 })
 input.files=dt.files
 if(input.files.length!==dt.files.length)throw Error('files')
}
function attachSelected(doc,key,refresh){
 if(!batch||linked!==$('job').value||doc.getElementById('job').value!==key)return say('راجع رقم الطلب قبل الربط.')
 const boxes=Array.from($('list').querySelectorAll('input:checked'))
 const parts=boxes.map(b=>batch.rows[Number(b.value)])
 if(!parts.length||parts.some(r=>!r||r.used||!r.images.length||(r.review&&!r.confirmed)))return say('حدد الصور المطلوبة فقط وراجع المرسل أولًا.')
 if(boxes.some(box=>box.parentElement.querySelector('select')?.value!=='print'))return say('اختر «صورة للطباعة» لكل صورة تنفيذ. المراجع لا تدخل الطباعة.')
 const input=doc.getElementById('pics'),imgs=parts.flatMap(r=>r.images)
 if(input.files.length+imgs.length>9)return say('الحد ٩ صور لكل بند مع الصور الموجودة.')
 if(!confirm('ضم '+imgs.length+' صورة إلى '+key+'؟ سيُلغى اعتماد البروفة السابقة لهذا البند.'))return
 try{
  transferPhotos(input,imgs,true)
  input.dispatchEvent(new Event('input',{bubbles:true}))
  markLinked(key,boxes,parts)
  refresh()
  say('تم ضم الصور إلى '+key+' • راجع الصور وأعد إنشاء البروفة.')
 }catch{say('تعذر ضم الصور. راجع الملفات داخل البند واستخدم اختيار الملفات اليدوي.')}
}
$('use').onclick=()=>{
 if(!batch||linked!==$('job').value){resetBatch();return say('أعد ربط الطلب بالشات')}
 const boxes=Array.from($('list').querySelectorAll('input:checked'))
 const chosen=boxes.map(b=>batch.rows[Number(b.value)])
 if(chosen.some(r=>r.used||(r.review&&!r.confirmed)))return say('راجع المرسل واختر أجزاء غير مستخدمة.')
 if(!boxes.length)return say('حدد تعليمات وصور بند واحد من الشات.')
 const imgs=[],refs=[],assets=[]
 for(const box of boxes){
 const part=batch.rows[Number(box.value)]
 if(part.images.length){
 const role=box.parentElement.querySelector('select').value
 if(!role)return say('حدد لكل صورة هل هي للطباعة أم مرجع فقط.')
 ;(role==='asset'?assets:role==='print'?imgs:refs).push(part.images[0])
 }
 }
 if(imgs.length>9)return say('الحد ٩ صور للطباعة في البند الواحد')
 const notes=chosen.map(r=>r.text).filter(Boolean).join('\n')
 if(!imgs.length&&batch.rows.some(r=>!r.used&&r.images.length&&!chosen.includes(r)&&chosen.some(c=>c.index===r.index))){
  if(!confirm('فيه صورة في نفس الرسالة لم تحددها. إنشاء بند بدون صور طباعة؟ اضغط إلغاء لتحديد الصورة أولًا.'))return
 }
 const kind=prompt('راجع أنه بند طباعة واحد للطلب '+linked+' من شات «'+batch.title+'». اكتب اسم البند أو ألغِ للمراجعة.',classify(notes).split(' • ')[0])
 if(!kind?.trim()||/^(مراجعة|استفسار|راجع تقسيم)/.test(kind.trim()))return say('اكتب اسم منتج الطباعة بعد التحقق من المطلوب.')
 if(assets.length&&(!/بصم[هة]/.test(kind)||assets.length>1))return say('حدد رسم حروف واحدًا فقط لبند البصمة.')
 createItem(kind,notes,imgs,refs,boxes,chosen,undefined,assets)
}
function createItem(kind,notes,imgs,refs,boxes,chosen,ai,assets=[]){
 const key=itemKey(linked,++counter),detail=document.createElement('details'),title=document.createElement('summary')
 title.textContent=key+' • '+kind.trim()+' • '+imgs.length+' صور طباعة • '+refs.length+' مراجع • مسودة'
 detail.append(title)
 for(const [index,asset] of assets.entries()){
  const panel=document.createElement('div')
  panel.textContent='عنصر تصميم • قالب البصمة يستخدم أول عنصر بعد مراجعة القص. راجع البروفة قبل الإرسال.'
  const img=new Image();img.src=asset.src;img.style='max-height:170px;display:block'
  const link=document.createElement('a');link.href=asset.src;link.download=key+'-asset-'+(index+1)+'.png'
  link.textContent='تنزيل عنصر التصميم '+(index+1)
  panel.append(img,link);detail.append(panel)
 }
 for(const ref of refs){
 const img=new Image();img.src=ref.src;img.alt='مرجع فقط';img.style='max-height:180px;max-width:95%'
 detail.append(img)
 }
 if(ai){
  const note=document.createElement('p')
  note.textContent='مقاس مقترح '+(ai.size||'غير محدد')+' • '+ai.instructions+' '+ai.missing
  detail.append(note)
 }
 const attach=document.createElement('button')
 attach.type='button';attach.disabled=true;attach.textContent='ضم الصور المحددة إلى '+key
 detail.append(attach)
 const frame=document.createElement('iframe')
 frame.title=key
 frame.onload=async()=>{
 const doc=frame.contentDocument
 if(!doc||!doc.getElementById('job'))return
 const input=doc.getElementById('pics')
 try{transferPhotos(input,imgs,false)}catch{say('تعذر تحميل صور البند. اختر الأصل من داخل البند.')}
 doc.getElementById('notes').value=notes
 doc.getElementById('guess').click()
 if(ai){
  const field=doc.getElementById('size')
  field.value=sizes.includes(ai.size)?ai.size:''
  doc.getElementById('caption').value=ai.caption
  doc.getElementById('parsed').textContent='مسودة للمراجعة • '+ai.instructions+' '+ai.missing+(field.value?'':' • اختر المقاس قبل التنفيذ')
 }
 const win=doc.defaultView
 const ready=win?.initFingerprint?.(kind,notes,assets)
 if(ready)await ready
 if(ai?.design&&win?.applyDesign)win.applyDesign(ai.design,assets.length)
 if(batch?.target&&win?.setDestination)win.setDestination(batch.target)
 else if(win)doc.getElementById('sent').textContent='لم نتأكد من هوية الشات تلقائيًا. استخدم نسخ البروفة بعد مراجعة المستلم.'
 const state=()=>{attach.hidden=doc.getElementById('layout')?.value==='board';title.textContent=key+' • '+kind.trim()+' • '+(doc.getElementById('layout')?.value==='board'?'قالب بصمة':input.files.length?input.files.length+' صور طباعة':'⚠ بدون صور طباعة')+' • '+(doc.getElementById('ok').checked?'اعتماد يدوي':doc.querySelector('canvas').hidden?'مسودة':'بروفة للمراجعة')}
 state()
 attach.disabled=false
 if(win&&ai&&doc.getElementById('size').value&&(input.files.length||doc.getElementById('layout').value==='board'))doc.getElementById('render').click()
 attach.onclick=()=>attachSelected(doc,key,state)
 doc.addEventListener('input',state)
 new MutationObserver(state).observe(doc.querySelector('canvas'),{attributes:true,attributeFilter:['hidden']})
 }
 frame.src='print.html#'+key
 detail.append(frame);detail.open=true
 $('items').append(detail)
 $('job').readOnly=true
 $('single').hidden=true;$('read').disabled=true;$('manual').disabled=true;$('cancel').hidden=true
 markLinked(key,boxes,chosen)
 say('تم إنشاء '+key+' • حدد رسائل البند التالي. المرجع لا يدخل الطباعة. راجع أي تعليمات ناقصة.')
}
if(window!==window.top&&!window.location?.search?.includes('intake')){
 $('source').hidden=true
 $('job').readOnly=true
 document.querySelector('h2').textContent='بند طباعة • '+$('job').value
 $('size').add(new Option('حدد المقاس',''),0)
 $('size').value=''
}
$('job').addEventListener('input',()=>{
 if(typeof prepareMark==='function'){const m=$('mark');m.token=(m.token||0)+1;m.cut=null;m.removeAttribute('src');$('cutPreview').removeAttribute('src');$('art').hidden=true;$('useMark').checked=$('plainMark').checked=false;for(const id of ['upper','lower','initials','dedication','dateA','dateB','localMark'])$(id).value=''}
 resetBatch();$('layout').value='grid';if(typeof showLayout==='function')showLayout();$('pics').value='';$('notes').value='';$('caption').value='';say('تم تفريغ بيانات الطلب السابق')
})
$('copy').onclick=async()=>{
 try{
 let blob=new Promise((resolve,reject)=>preview().toBlob(b=>b?resolve(b):reject(),'image/png'))
 await navigator.clipboard.write([new ClipboardItem({'image/png':blob})])
 say('تم النسخ. راجع الشات والصق البروفة بـ Ctrl+V.')
 }catch{say('تعذر نسخ الصورة، استخدم تنزيل البروفة')}
}
