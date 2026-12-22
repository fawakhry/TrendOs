// Runs in an isolated world only when the operator requests a snapshot.
function snapshot(){
 if(location.origin!=='https://web.whatsapp.com')return null
 const main=document.querySelector('#main')
 if(!main)return null
 const header=main.querySelector('header')
 const title=header?.querySelector('span[title]')?.title||header?.innerText?.split('\n')[0]
 if(!title)return null
 let total=0
 const rows=Array.from(main.querySelectorAll('.message-in')).slice(-35).map(el=>{
  const text=Array.from(el.querySelectorAll('span.selectable-text')).filter(t=>!t.parentElement.closest('span.selectable-text')).map(t=>t.innerText).join('\n').slice(0,2500)
  const stamp=el.querySelector('[data-pre-plain-text]')?.getAttribute('data-pre-plain-text')?.slice(0,100)||''
  const images=[]
  let missing=false
  for(const img of el.querySelectorAll('img')){
   let w=img.naturalWidth,h=img.naturalHeight
   if(Math.max(w,h)<120||img.closest('button')?.getAttribute('aria-label')==='emoji')continue
   if(w*h>16000000||total>=14000000){missing=true;continue}
   try{
    let cv=document.createElement('canvas');cv.width=w;cv.height=h
    cv.getContext('2d').drawImage(img,0,0)
    const src=cv.toDataURL('image/png')
    if(!src.startsWith('data:image/png;base64,')||total+src.length>14000000){missing=true;continue}
    total+=src.length;images.push({src,w,h})
   }catch{missing=true}
  }
  return {text,stamp,images,missing}
 }).filter(r=>r.text||r.images.length||r.missing)
 return {title,rows}
}
let counter=0
let batch,linked='',busy=false
function resetBatch(){
 batch=null;linked='';$('list').replaceChildren();$('use').hidden=$('cancel').hidden=true
}
function say(s){$('status').textContent=s}
$('cancel').onclick=()=>{resetBatch();say('تم إلغاء الاختيار')}
$('read').onclick=async()=>{
 if(busy)return
 if(counter)return say('لمنع خلط شاتين استخدم القائمة الحالية. افتح مصممًا جديدًا لاستيراد شات آخر.')
 resetBatch()
 const id=$('job').value
 if(!/^\d{1,12}(-\d+)?$/.test(id))return say('اكتب رقم الأوردر والبند أولاً')
 busy=true
 try{
 const url='https://web.whatsapp.com/*'
 if(!await chrome.permissions.request({origins:[url]}))return say('لم تمنح صلاحية واتساب. يمكنك اختيار الصور يدويًا.')
 const tabs=await chrome.tabs.query({url,currentWindow:true})
 if(tabs.length!==1)return say('افتح تاب واتساب ويب واحدة في نفس نافذة كروم ثم أعد المحاولة.')
 const [result]=await chrome.scripting.executeScript({target:{tabId:tabs[0].id},func:snapshot})
 const data=result?.result
 if(!data?.rows.length)return say('لم تظهر رسائل واردة. افتح المحادثة وحمّل الصور أو استخدم الاختيار اليدوي.')
 if(id!==$('job').value)return say('اتغير رقم الطلب، أعد الاستيراد')
 batch={title:data.title,rows:pieces(data.rows)};linked=id
 say('الشات «'+data.title+'» • الطلب '+id+' • راجع الهوية واختر رسائل الطلب فقط. الصور المعروضة قد تكون مصغّرة.')
 batch.rows.forEach((r,i)=>{
 if(r.index===undefined)return
 const line=document.createElement('div'),box=document.createElement('input')
 line.style='display:block;border-bottom:1px solid #ccd;padding:8px;white-space:pre-wrap;overflow-wrap:anywhere'
 box.type='checkbox';box.value=i
 box.setAttribute('aria-label','تحديد جزء من الرسالة '+(r.index+1))
 line.append(document.createTextNode('رسالة '+(r.index+1)+' | '+r.hint+' '))
 if(r.images.length){
 const role=document.createElement('select')
 role.add(new Option('اختار دور الصورة',''))
 role.add(new Option('صورة للطباعة','print'))
 role.add(new Option('مرجع للتصميم فقط','ref'))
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
 $('list').scrollTop=$('list').scrollHeight
 }catch{resetBatch();say('تعذر الوصول للشات. راجع الصلاحية أو استخدم الاختيار اليدوي.')}
 finally{busy=false}
}
$('use').onclick=()=>{
 if(!batch||linked!==$('job').value){resetBatch();return say('أعد ربط الطلب بالشات')}
 const boxes=Array.from($('list').querySelectorAll('input:checked'))
 const chosen=boxes.map(b=>batch.rows[Number(b.value)])
 if(!boxes.length)return say('حدد تعليمات وصور بند واحد من الشات.')
 const imgs=[],refs=[]
 for(const box of boxes){
 const part=batch.rows[Number(box.value)]
 if(part.images.length){
 const role=box.parentElement.querySelector('select').value
 if(!role)return say('حدد لكل صورة هل هي للطباعة أم مرجع فقط.')
 ;(role==='print'?imgs:refs).push(part.images[0])
 }
 }
 if(imgs.length>9)return say('الحد ٩ صور للطباعة في البند الواحد')
 const notes=chosen.map(r=>r.text).filter(Boolean).join('\n')
 const kind=prompt('راجع أنه بند طباعة واحد للطلب '+linked+' من شات «'+batch.title+'». اكتب اسم البند أو ألغِ للمراجعة.',classify(notes).split(' • ')[0])
 if(!kind?.trim()||/^(مراجعة|استفسار|راجع تقسيم)/.test(kind.trim()))return say('اكتب اسم منتج الطباعة بعد التحقق من المطلوب.')
 const key=itemKey(linked,++counter),detail=document.createElement('details'),title=document.createElement('summary')
 title.textContent=key+' • '+kind.trim()+' • '+imgs.length+' صور طباعة • '+refs.length+' مراجع • مسودة'
 detail.append(title)
 for(const ref of refs){
 const img=new Image();img.src=ref.src;img.alt='مرجع فقط';img.style='max-height:180px;max-width:95%'
 detail.append(img)
 }
 const frame=document.createElement('iframe')
 frame.title=key
 frame.onload=()=>{
 const doc=frame.contentDocument
 if(!doc||!doc.getElementById('job'))return
 const dt=new DataTransfer()
 imgs.forEach(({src},i)=>{
 const bytes=Uint8Array.from(atob(src.split(',')[1]),ch=>ch.charCodeAt(0))
 dt.items.add(new File([bytes],'photo-'+i+'.png',{type:'image/png'}))
 })
 doc.getElementById('pics').files=dt.files
 doc.getElementById('notes').value=notes
 doc.getElementById('guess').click()
 const state=()=>{title.textContent=key+' • '+kind.trim()+' • '+(doc.getElementById('ok').checked?'اعتماد يدوي':doc.querySelector('canvas').hidden?'مسودة':'بروفة للمراجعة')}
 doc.addEventListener('input',state)
 new MutationObserver(state).observe(doc.querySelector('canvas'),{attributes:true,attributeFilter:['hidden']})
 }
 frame.src='print.html#'+key
 detail.append(frame);detail.open=true
 $('items').append(detail)
 $('job').readOnly=true
 $('single').hidden=true;$('read').disabled=true;$('cancel').hidden=true
 boxes.forEach(box=>{box.checked=false;box.disabled=true;box.parentElement.append(document.createTextNode(' ← '+key))})
 say('تم إنشاء '+key+' • حدد رسائل البند التالي. المرجع لا يدخل الطباعة. راجع أي تعليمات ناقصة.')
}
if(window!==window.top){
 $('source').hidden=true
 $('job').readOnly=true
 document.querySelector('h2').textContent='بند طباعة • '+$('job').value
 $('size').add(new Option('حدد المقاس',''),0)
 $('size').value=''
}
$('job').addEventListener('input',()=>{
 resetBatch();$('pics').value='';$('notes').value='';$('caption').value='';say('تم تفريغ بيانات الطلب السابق')
})
$('copy').onclick=async()=>{
 try{
 let blob=new Promise((resolve,reject)=>preview().toBlob(b=>b?resolve(b):reject(),'image/png'))
 await navigator.clipboard.write([new ClipboardItem({'image/png':blob})])
 say('تم النسخ. راجع الشات والصق البروفة بـ Ctrl+V.')
 }catch{say('تعذر نسخ الصورة، استخدم تنزيل البروفة')}
}
