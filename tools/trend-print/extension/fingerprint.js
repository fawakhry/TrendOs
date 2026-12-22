function boardData(notes){
 const names=notes.match(/(?:^|\s)([ء-ي]+)\s+كبير[هة]?\s+و?فوق(?:ها|ه|يها)?\s+([ء-ي]+)/u)
 const pair=notes.match(/(?:^|\n)\s*([ء-ي])\s+([ء-ي])\s*(?=\n|$)/)
 const dates=notes.match(/[0-9٠-٩]{1,2}\s*(?:يناير|فبراير|مارس|أبريل|ابريل|مايو|يونيو|يوليو|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر|محرم|صفر|ربيع\s*\S+|جماد[ىي]\s*\S+|رجب|شعبان|رمضان|شوال|ذو\s*\S+|[/-]\s*[0-9٠-٩]{1,2}\s*[/-])\s*[0-9٠-٩]{4}(?:\s*هـ?)?/gu)||[]
 return {upper:names?.[2]||'',lower:names?.[1]||'',initials:pair?pair[1]+' '+pair[2]:'',dateA:dates[0]||'',dateB:dates[1]||''}
}
function showLayout(){
 const board=$('layout').value==='board'
 $('board').hidden=!board;$('photos').hidden=board
 clear()
}
function initFingerprint(kind,notes,assets=[]){
 if(!/بصم[هة]/.test(kind||notes))return
 $('layout').value='board'
 showLayout()
 for(const [id,value] of Object.entries(boardData(notes)))$(id).value=value
 if(assets.length){
  return prepareMark(assets[0])
 }
}
function paintBoard(){
 const read=id=>$(id).value.trim()
 if(!read('upper')||!read('lower'))throw Error('راجع الاسم العلوي والسفلي في حقول البصمة.')
 const [w,h]=read('size').split('x').map(s=>Math.round(Number(s)*300/2.54))
 if(!(h>w&&w>0))throw Error('اختار مقاس رأسي للبصمة.')
 c.width=w;c.height=h
 g.fillStyle='#fff';g.fillRect(0,0,w,h)
 g.save()
 try{
 g.scale(w/1000,w/1000)
 const H=1000*h/w
 for(const d of [35,42]){
  g.strokeStyle=d===35?'#987744':'#cebd9d';g.lineWidth=d===35?2:1
  g.strokeRect(d,d,1000-2*d,H-2*d)
 }
 function oval(x,y,a,b,r,color){
  g.fillStyle=color;g.beginPath();g.ellipse(x,y,a,b,r,0,Math.PI*2);g.fill()
 }
 for(const x of [0,1000])for(const y of [0,H]){
  g.save();g.translate(x,y);g.scale(x?-1:1,y?-1:1)
  for(let side=0;side<2;side++){
   g.strokeStyle='#967d57';g.lineWidth=1.8;g.beginPath();g.moveTo(60,60);g.quadraticCurveTo(190,120,340,55);g.stroke()
   for(let i=0;i<11;i++){
    let t=i/11,a=60+260*t+20*t*t,b=60+120*t-125*t*t
    oval(a+12,b-10,18,5,-.65,'#a6ada1');oval(a+15,b+9,19,6,.45,'#d7d8c8')
   }
   for(const [a,b,r] of [[78,85,23],[155,90,13],[237,85,9]]){
    for(let j=0;j<8;j++){let t=j*Math.PI/4;oval(a+r*Math.cos(t),b+r*Math.sin(t),r,r*.55,t,j%2?'#e9dace':'#f3eae1')}
    oval(a,b,r*.55,r*.55,0,'#b4955f')
   }
   g.transform(0,1,1,0,0,0)
  }
  g.restore()
 }
 function words(value,x,y,size,width,color='#302923'){
  if(!value)return
  g.textAlign='center';g.direction='rtl';g.textBaseline='middle';g.fillStyle=color
  g.font='bold '+size+'px "Traditional Arabic",serif'
  g.font='bold '+Math.min(size,size*width/Math.max(1,g.measureText(value).width))+'px "Traditional Arabic",serif'
  g.fillText(value,x,y*H)
 }
 if(!$('art').hidden&&$('useMark').checked){
  const auto=read('cropMode')==='auto'
  const m=auto?$('mark').cut:$('mark')
  if(!m)throw Error('راجع صورة الحروف واختر القص اليدوي لو لم تظهر المعاينة.')
  const W=auto?m.width:m.naturalWidth,Y=auto?m.height:m.naturalHeight
  const [a,b,l,r]=['cropTop','cropBottom','cropLeft','cropRight'].map(id=>auto?0:Number(read(id))/100)
  if(!W||[a,b,l,r].some(v=>!Number.isFinite(v)||v<0)||a+b>=.98||l+r>=.98)throw Error('راجع تحميل الحروف وحدود القص.')
  const sw=W*(1-l-r),sh=Y*(1-a-b),k=Math.min(245/sw,H*.19/sh)
  g.save()
  g.globalCompositeOperation='multiply'
  g.drawImage(m,W*l,Y*a,sw,sh,500-k*sw/2,.21*H-k*sh/2,k*sw,k*sh)
  g.restore()
 }else words(read('initials'),500,.21,114,350,'#856635')
 words(read('upper'),500,.365,78,640)
 words(read('lower'),500,.465,118,700)
 words('◆',500,.545,21,40,'#a58654')
 words(read('dateA'),500,.598,44,700);words(read('dateB'),500,.655,38,700)
 for(const x of [283,717]){
  g.fillStyle='#ad966e';g.fillRect(x-100,.834*H,200,1.7)
  words(x===717?'العريس':'العروسة',x,.864,34,250)
 }
 }finally{g.restore()}
}
// Isolate central black artwork between horizontal gaps on a light background.
// This is geometric cropping only, never OCR or a redraw.
function inkBox(data,w,h){
 if(w<60||h<90)return null
 const rows=[],gap=Math.max(3,Math.round(h*.048))
 for(let y=0;y<h;y++){
  let left=w,right=-1,count=0,color=0
  for(let x=0;x<w;x++){
   const i=(y*w+x)*4,r=data[i],g=data[i+1],b=data[i+2]
   if(data[i+3]<128||r+g+b>480)continue
   left=Math.min(left,x);right=x;count++
   if(Math.max(r,g,b)-Math.min(r,g,b)>50)color++
  }
  if(count>=Math.max(1,w*.002))rows.push({y,left,right,count,color})
 }
 const bands=[]
 for(const row of rows){
  let band=bands.at(-1)
  if(!band||row.y-band.bottom>gap){
   band={top:row.y,left:w,right:0,count:0,color:0};bands.push(band)
  }
  band.bottom=row.y;band.left=Math.min(band.left,row.left);band.right=Math.max(band.right,row.right)
  band.count+=row.count;band.color+=row.color
 }
 const choices=bands.filter(b=>b.top<h*.55&&b.bottom>h*.45&&b.bottom-b.top>h*.22)
 if(choices.length!==1)return null
 const b=choices[0],width=b.right-b.left+1,height=b.bottom-b.top+1
 if(b.left<w*.035||b.right>w*.965||b.top<h*.035||b.bottom>h*.965||
    Math.abs((b.left+b.right)/2-w/2)>w*.17||width<w*.16||b.color>b.count*.05||
    b.count<width*height*.045||b.count>width*height*.62)return null
 const x=Math.max(0,b.left-Math.ceil(.02*w)),y=Math.max(0,b.top-Math.ceil(.012*h))
 return {x,y,width:Math.min(w,b.right+1+Math.ceil(.02*w))-x,height:Math.min(h,b.bottom+1+Math.ceil(.012*h))-y}
}
async function prepareMark(asset){
 const m=$('mark'),message=$('cropStatus')
 $('art').hidden=false;$('useMark').checked=true
 $('cropMode').value='auto'
 m.src=asset.src
 message.textContent='جاري فصل رسم الحروف…'
 try{
  await m.decode()
  const cv=document.createElement('canvas'),k=Math.min(1,1800/Math.max(m.naturalWidth,m.naturalHeight))
  cv.width=Math.round(m.naturalWidth*k);cv.height=Math.round(m.naturalHeight*k)
  const ctx=cv.getContext('2d')
  ctx.drawImage(m,0,0,cv.width,cv.height)
  const box=inkBox(ctx.getImageData(0,0,cv.width,cv.height).data,cv.width,cv.height)
  if(!box)throw Error()
  const cut=document.createElement('canvas')
  cut.width=Math.round(box.width/k);cut.height=Math.round(box.height/k)
  cut.getContext('2d').drawImage(m,box.x/k,box.y/k,cut.width,cut.height,0,0,cut.width,cut.height)
  m.cut=cut
  $('cutPreview').src=cut.toDataURL('image/png')
  $('cutPreview').hidden=false
  message.textContent='تم اقتراح قص الحروف. تأكد أن كل النقط والهمزات ظاهرة من غير واجهة الموبايل. راجع دقة الأصل قبل الطباعة.'
 }catch{
  message.textContent='تعذر فصل الحروف بثقة. اختر القص اليدوي واضبط النسب من الصورة الأصلية.'
 }
}
