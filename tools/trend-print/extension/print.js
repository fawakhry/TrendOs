const $=id=>document.getElementById(id),c=document.querySelector('canvas'),g=c.getContext('2d')
const sizes=['21x9','20x9','4x6','7x10','10x15','15x21','20x30','30x40','40x50','50x60','50x70','60x90']
sizes.forEach(s=>$('size').add(new Option(s,s)))
$('job').value=location.hash.slice(1)
let ver,seq=0,autoText=''
function clear(){$('sendProof').disabled=true;$('sent').textContent='';seq++;c.hidden=true;$('info').textContent='';$('ok').checked=false;for(let k of ['copy','proof','reply','ok','save'])$(k).disabled=true}
document.querySelectorAll('input:not(#ok),select,textarea').forEach(a=>a.oninput=clear)
if(typeof showLayout==='function')$('layout').onchange=showLayout
function suggest(){
 const parsed=parseCaption($('notes').value)
 const field=$('caption')
 if(!field.value||field.value===autoText){
  field.value=autoText=parsed.text
  $('parsed').textContent=(parsed.text?'اقتراح من الرسالة، راجعه قبل إنشاء البروفة. ':'لم تتحدد عبارة واحدة. راجع النص قبل الطباعة. ')+(parsed.strip?'الشريط الأبيض تحت الصورة تعليمات تنسيق.':'')
 }else $('parsed').textContent='احتفظنا بعبارتك اليدوية. امسحها وأعد الاستخراج لاستبدالها.'
}
$('notes').addEventListener('input',suggest)
$('guess').onclick=()=>{
suggest()
if(typeof initFingerprint==='function')initFingerprint('',$('notes').value)
clear();if(window!==window.top)$('size').value='';let t=$('notes').value.replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\s/g,'')
t=t.replace(/في/g,'×');let s=sizes.filter(x=>new RegExp('(^|\\D)'+x.replace('x','[xX×*ف]')+'(?!\\d)').test(t))
if(s.length===1){$('size').value=s[0];$('info').textContent='راجع المقاس المقترح قبل إنشاء البروفة'}else $('info').textContent='حدد المقاس يدويًا'
}
$('render').onclick=async()=>{
clear();const run=seq,f=[...$('pics').files],n=f.length
if(!/^\d{1,12}(-\d+)?(-P\d+)?$/.test($('job').value))return alert('راجع رقم الأوردر والبند.')
if($('layout').value==='board'){
 try{paintBoard();finishProof(false)}catch(e){$('info').textContent=e.message}
 return
}
if(!n)return $('info').textContent=('البند بدون صورة. اختر صورة للطباعة من القائمة واضغط ضم الصور المحددة فوق البند، أو اختر ملفًا من جهازك.')
if(n>9)return alert('الحد الأقصى ٩ صور لكل بند.')
if(!$('size').value)return alert('اختر مقاس البند أولاً')
const entered=$('caption').value.trim(),parsed=parseCaption(entered)
if(parsed.strip){
 if(!parsed.text)return alert('افصل تعليمات الشريط عن العبارة المطبوعة أولًا.')
 $('caption').value=parsed.text
 $('parsed').textContent='فصلنا تعليمات الشريط. راجع العبارة ثم اضغط إنشاء البروفة مرة أخرى.'
 return
}
if(entered.length>350)return alert('العبارة طويلة جدًا للشريط. اختصر النص قبل الطباعة.')
let [w,h]=$('size').value.split('x').map(x=>Math.round(x*300/2.54))
c.width=w;c.height=h;g.fillStyle='white';g.fillRect(0,0,w,h)
let label=$('caption').value.trim(),area=label?h*.88:h,cols=Math.min(n,Math.ceil(Math.sqrt(n*w/area))),rows=Math.ceil(n/cols),low=false
try{
for(let i=0;i<n;i++){
let b=await createImageBitmap(f[i]);if(run!==seq){b.close();return}
const slot=typeof photoSlot==='function'?photoSlot(i,n,w,area):null
let row=Math.floor(i/cols),cw=slot?.w??w/Math.min(cols,n-row*cols),ch=slot?.h??area/rows,k=Math.min(cw/b.width,ch/b.height),bw=k*b.width,bh=k*b.height
low ||= k>1.5
g.drawImage(b,(slot?.cx??(w-(i%cols+.5)*cw))-bw/2,(slot?.cy??((row+.5)*ch))-bh/2,bw,bh);b.close()
}
if(label&&!paintCaption(g,label,w,h,area))return alert('تعذر تنسيق العبارة. اختصر النص.')
finishProof(low)
}catch{$('info').textContent='تعذر قراءة إحدى الصور، جرب JPG'}
}
function finishProof(low){
const {width:w,height:h}=c
ver=$('job').value+'_'+$('size').value+'_'+Date.now()
$('info').textContent=ver+' • '+w+' × '+h+(low?' • تنبيه، دقة صورة أو أكثر أقل من 200 نقطة بالبوصة':'')
c.hidden=false;for(let k of ['copy','proof','reply','ok'])$(k).disabled=false
$('sendProof').disabled=false
c.scrollIntoView?.({block:'nearest'})
}
$('reply').onclick=()=>navigator.clipboard.writeText('دي بروفة طلبك رقم '+ver+' ❤️ راجع الصور والكتابة والمقاس ورد على البروفة دي بكلمة اعتمد أو اكتب التعديل المطلوب.')
$('ok').onchange=()=>$('save').disabled=!$('ok').checked
function download(canvas,path){
const item=$('job').value
let name='TrendPrint/'+(item.includes('-P')?item.split('-P')[0]+'/'+item+'/':'')+path+'/'+ver+'.jpg'
canvas.toBlob(async blob=>{
if(!blob)return alert('تعذر تصدير الصورة')
let a=new Uint8Array(await blob.arrayBuffer())
if(String.fromCharCode(...a.slice(6,10))==='JFIF')a.set([1,1,44,1,44],13)
else return alert('تعذر تثبيت دقة الملف')
let url=URL.createObjectURL(new Blob([a],{type:'image/jpeg'}))
try{await chrome.downloads.download({url,filename:name})}catch{alert('تعذر التنزيل')}finally{setTimeout(()=>URL.revokeObjectURL(url),60000)}
},'image/jpeg',.98)}
function preview(){let p=document.createElement('canvas'),k=Math.min(1,1200/Math.max(c.width,c.height));p.width=c.width*k;p.height=c.height*k;p.getContext('2d').drawImage(c,0,0,p.width,p.height);return p}
$('proof').onclick=()=>download(preview(),'Proofs')
$('save').onclick=()=>{if($('ok').checked){download(c,'Ready/'+$('size').value);$('save').disabled=true}}

$('plainMark').onchange=()=>{if($('plainMark').checked)$('useMark').checked=false;clear()}
$('useMark').onchange=()=>{if($('useMark').checked)$('plainMark').checked=false;clear()}
$('localMark').onchange=async()=>{
 const file=$('localMark').files[0]
 if(!file)return
 clear()
 const src=URL.createObjectURL(file)
 try{await prepareMark({src})}finally{URL.revokeObjectURL(src)}
}
