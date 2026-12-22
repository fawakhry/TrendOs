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
let batch,linked='',busy=false
function resetBatch(){
 batch=null;linked='';$('list').replaceChildren();$('use').hidden=$('cancel').hidden=true
}
function say(s){$('status').textContent=s}
$('cancel').onclick=()=>{resetBatch();say('تم إلغاء الاختيار')}
$('read').onclick=async()=>{
 if(busy)return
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
 batch=data;linked=id
 say('الشات «'+data.title+'» • الطلب '+id+' • راجع الهوية واختر رسائل الطلب فقط. الصور المعروضة قد تكون مصغّرة.')
 data.rows.forEach((r,i)=>{
 const line=document.createElement('label'),box=document.createElement('input')
 line.style='display:block;border-bottom:1px solid #ccd;padding:8px;white-space:pre-wrap;overflow-wrap:anywhere'
 box.type='checkbox';box.value=i
 line.append(box,document.createTextNode(r.stamp+' '+r.text+(r.missing?' [صورة لم تُنقل، اختر الأصل يدويًا]':'')))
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
 const chosen=Array.from($('list').querySelectorAll('input:checked'),b=>batch.rows[Number(b.value)])
 const imgs=chosen.flatMap(r=>r.images)
 if(!chosen.length||imgs.length>9||chosen.some(r=>r.missing))return say('اختر رسائل كاملة بحد أقصى ٩ صور. للصور غير المتاحة استخدم الأصل يدويًا.')
 if(!confirm('هل تأكدت أن شات «'+batch.title+'» يخص الطلب '+linked+'؟ سيتم استبدال النص والصور السابقة ومسح العبارة.'))return
 let dt=new DataTransfer()
 imgs.forEach(({src},i)=>{
 let bytes=Uint8Array.from(atob(src.split(',')[1]),ch=>ch.charCodeAt(0))
 dt.items.add(new File([bytes],'photo-'+i+'.png',{type:'image/png'}))
 })
 clear();$('pics').files=dt.files;$('caption').value='';$('notes').value=chosen.map(r=>r.text).join('\n')
 $('guess').click();resetBatch();say('تم نقل '+imgs.length+' صورة. راجع المقاس واكتب العبارة المطلوبة ثم أنشئ البروفة.')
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
