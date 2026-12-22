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
 $('plainMark').checked=false
 if(assets.length){
  return prepareMark(assets[0])
 }
}
function paintBoard(){
 const read=id=>$(id).value.trim()
 if(($('art').hidden||!$('useMark').checked)&&!$('plainMark').checked)throw Error('اربط صورة الحروف أو اختار صراحةً استخدام حروف مكتوبة فقط.')
 if(!read('upper')||!read('lower'))throw Error('راجع الاسم العلوي والسفلي في حقول البصمة.')
 const [w,h]=read('size').split('x').map(s=>Math.round(Number(s)*300/2.54))
 if(!(h>w&&w>0))throw Error('اختار مقاس رأسي للبصمة.')
 c.width=w;c.height=h
 g.fillStyle='#fff';g.fillRect(0,0,w,h)
 g.save()
 try{
 g.scale(w/1000,w/1000)
 const H=1000*h/w
 const style=typeof boardStyle==='function'?boardStyle():null
 const inks=style?.inks||['#302923','#a58654','#e5d8d3','#a7a699']
 if(!style||style.frame==='floral')floralFrame(g,H,inks)
 else lineFrame(g,H,style)
 function words(value,x,y,size,width,color=inks[0]){
  if(!value)return
  g.textAlign='center';g.direction='rtl';g.textBaseline='middle';g.fillStyle=color
  g.font='bold '+size+'px "Noto Naskh Arabic","Arabic Typesetting","Traditional Arabic","DejaVu Sans",Arial,serif'
  g.font='bold '+Math.min(size,size*width/Math.max(1,g.measureText(value).width))+'px "Noto Naskh Arabic","Arabic Typesetting","Traditional Arabic","DejaVu Sans",Arial,serif'
  g.fillText(value,x,y*H)
 }
 words(read('dedication'),500,.168,27,600)
 if(!$('art').hidden&&$('useMark').checked){
  const auto=read('cropMode')==='auto'
  const m=auto?$('mark').cut:$('mark')
  if(!m)throw Error('راجع صورة الحروف واختر القص اليدوي لو لم تظهر المعاينة.')
  const W=auto?m.width:m.naturalWidth,Y=auto?m.height:m.naturalHeight
  const [a,b,l,r]=['cropTop','cropBottom','cropLeft','cropRight'].map(id=>auto?0:Number(read(id))/100)
  if(!W||[a,b,l,r].some(v=>!Number.isFinite(v)||v<0)||a+b>=.98||l+r>=.98)throw Error('راجع تحميل الحروف وحدود القص.')
  const sw=W*(1-l-r),sh=Y*(1-a-b),k=Math.min(220/sw,H*.157/sh)
  g.save()
  g.globalCompositeOperation='multiply'
  g.drawImage(m,W*l,Y*a,sw,sh,500-k*sw/2,.275*H-k*sh/2,k*sw,k*sh)
  g.restore()
 }else words(read('initials'),500,.275,105,350,'#856635')
 const emphasis=style?.emphasis||'lower'
 words(read('upper'),500,.402,emphasis==='upper'?99:emphasis==='equal'?89:77,595)
 words(read('lower'),500,.49,emphasis==='upper'?77:emphasis==='equal'?89:113,610)
 words('◆',500,.558,21,40,inks[1])
 words(read('dateA'),500,.603,44,700);words(read('dateB'),500,.655,38,700)
 for(const x of [297,703]){
  g.fillStyle=inks[1];g.fillRect(x-100,.785*H,200,1.7)
  words(x===703?'العريس':'العروسة',x,.813,29,250)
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
 m.cut=null;$('cutPreview').hidden=true
 $('plainMark').checked=false
 for(const key of ['cropTop','cropBottom','cropLeft','cropRight'])$(key).value='0'
 const token=m.token=(m.token||0)+1
 m.src=asset.src
 message.textContent='جاري فصل رسم الحروف…'
 try{
  await m.decode()
  if(m.token!==token)return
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
  if(m.token!==token)return
  message.textContent='تعذر فصل الحروف بثقة. اختر القص اليدوي واضبط النسب من الصورة الأصلية.'
 }
}
function floralFrame(g,H,inks){
 const tau=2*Math.PI
 function stroke(color,width){g.lineWidth=width;g.strokeStyle=color;g.stroke()}
 function leaf(x,y,a,L,W,fill){
  g.save();g.translate(x,y);g.rotate(a);g.beginPath();g.moveTo(0,0)
  g.bezierCurveTo(L*.28,-W,L*.74,-W*.78,L,0)
  g.bezierCurveTo(L*.62,W*.68,L*.37,W,0,0)
  g.fillStyle=fill;g.fill();stroke('#807565',.8)
  g.beginPath();g.moveTo(0,0);g.lineTo(L*.88,0);stroke('#827e72',.7)
  g.restore()
 }
 function rose(x,y,r,offset){
  g.save();g.translate(x,y);g.rotate(offset);g.scale(r/30,r/30)
  for(let k=0;k<4;k++){
   const n=9-k*2
   for(let j=0;j<n;j++){
    g.rotate(tau/n);g.beginPath();g.moveTo(-5,2)
    g.bezierCurveTo(-28,-19,-7,-35,2,-29)
    g.bezierCurveTo(18,-33,22,-10,3,3)
    g.fillStyle=['#fffdfa','#f2eae5',inks[2],inks[1]][k];g.fill();stroke('#82736c',1)
    g.beginPath();g.moveTo(-11,-19);g.quadraticCurveTo(-6,-28,4,-26);stroke('#ab9a90',.9)
   }
   g.scale(.73,.73);g.rotate(.43)
  }
  g.fillStyle='#756256';g.beginPath();g.arc(0,0,6,0,tau);g.fill();g.restore()
 }
 function vine(points,n,seed){
  const [x,y,u,v,s,t,a,b]=points
  function at(p){
   const q=1-p
   return [x*q**3+3*u*q*q*p+3*s*q*p*p+a*p**3,y*q**3+3*v*q*q*p+3*t*q*p*p+b*p**3]
  }
  g.beginPath();g.moveTo(x,y);g.bezierCurveTo(u,v,s,t,a,b);stroke(inks[1],2)
  for(let i=0;i<n;i++){
   const p=(i+.3)/n,[X,Y]=at(p),[U,V]=at(p+.01),angle=Math.atan2(V-Y,U-X)
   for(const side of [-1,1]){
    const j=i*7+seed+side
    leaf(X,Y,angle+side*(.64+.3*Math.cos(j*5)),22+9*Math.sin(j*2),6+3*Math.sin(j),['#c5c4b8','#e9e5d8','#a4a699','#f5f1e9'][(j+8)%4])
    if(i%3===1){
     const l=angle+side*1.28
     g.beginPath();g.moveTo(X,Y);g.lineTo(X+30*Math.cos(l),Y+30*Math.sin(l));stroke('#9e896c',1)
     rose(X+30*Math.cos(l),Y+30*Math.sin(l),7,l)
    }
   }
  }
  for(let i=1;i<n;i+=4){
   const [X,Y]=at(i/n);rose(X,Y,10+6*Math.sin(i+seed),i)
  }
 }
 for(const right of [false,true]){
  g.save()
  if(right){g.translate(1000,0);g.scale(-1,1)}
  vine([500,77,390,117,243,20,174,158],20,3)
  vine([174,158,36,184,146,H*.34,101,H*.49],23,7)
  vine([101,H*.49,65,H*.64,146,H-265,164,H-171],23,4)
  vine([164,H-171,226,H-27,345,H-99,419,H-85],16,6)
  vine([419,H-85,435,H-175,492,H-153,500,H-151],7,2)
  for(const [x,y,r] of [[167,156,26],[301,94,20],[92,H*.51,36],[128,H*.47,21],[91,H*.56,22],[165,H-170,24],[318,H-91,27],[418,H-84,24]]){
   for(let j=0;j<9;j++)leaf(x,y,j*tau/9,r*1.8,r*.42,j%2?inks[3]:'#e3ded3')
   rose(x,y,r,x)
  }
  g.restore()
 }
 g.beginPath();g.arc(500,99,62,0,tau);g.fillStyle='white';g.fill();stroke('#b19870',1.5)
 for(let j=0;j<20;j++){
  const a=j*tau/20;rose(500+62*Math.cos(a),99+62*Math.sin(a),j%2?5:9,a)
 }
 rose(500,99,35,.5)
}
