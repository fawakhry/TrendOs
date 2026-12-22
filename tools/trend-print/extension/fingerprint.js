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
  $('mark').src=assets[0].src
  $('art').hidden=false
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
  const m=$('mark'),a=Number(read('cropTop'))/100,b=Number(read('cropBottom'))/100
  if(!m.naturalWidth||a<0||b<0||a+b>=.98)throw Error('راجع تحميل الحروف وحدود القص.')
  const sh=m.naturalHeight*(1-a-b),k=Math.min(245/m.naturalWidth,H*.19/sh)
  g.drawImage(m,0,m.naturalHeight*a,m.naturalWidth,sh,500-k*m.naturalWidth/2,.21*H-k*sh/2,k*m.naturalWidth,k*sh)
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
