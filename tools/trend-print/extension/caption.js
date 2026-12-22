// A conservative local suggestion. Never copy the entire chat into the artwork.
function parseCaption(source){
 const s=source.replace(/[\u200e\u200f\u061c]/g,'').replace(/\r/g,'').trim()
 const strip=/(?:^|[\s،,])(?:(?:و?ال)?(?:جمل[ةه]|عبار[ةه]|كلام|كتاب[ةه]|نص)\s*[:：،-]?\s*)?(?:تكون\s+|تتكتب\s+|تكتب\s+)?(?:على\s+|علي\s+|في\s+|ب)?(?:ال)?شريط\s*(?:لونه\s*)?(?:[أا]بيض|بيضا)[^\n]*/u
 const m=s.match(strip)
 const before=m?s.slice(0,m.index).trim():s
 const dims=/[0-9٠-٩]{1,3}\s*(?:[×xX*]|في|ف)\s*[0-9٠-٩]{1,3}/u
 const marker=/^(?:و?(?:اكتب(?:ي|لي)?|أكتب|نكتب|يتكتب|مكتوب|تكتب|اكتبوا)(?:\s+(?:عليها|عليه|تحتها|تحت|عليهم))?\s*(?:ال)?(?:جمل[ةه]|عبار[ةه])?|(?:ال)?(?:جمل[ةه]|عبار[ةه]|النص))\s*[:：،\-]?\s+/u
 const meta=/^(?:تابلو[هة]?|طابلو[هة]?|برواز|مج|مقاس|حماي[هة]|جلد|حفر|بصم[هة]|مطبعجي|لو تجهز|محتاج|عايز|عاوز|بخط|بلون|بشريط|من تحت|التسليم|الاستلام|ضروري|لو سمحت|اسم العميل|عدد)(?:\s|$)|[؟?]|^\[|^[0-9٠-٩]+[:/]/u
 const lines=before.split(/\n+/).map(v=>v.trim()).filter(Boolean)
 const last=lines.findLastIndex(v=>dims.test(v))
 const relevant=lines.slice(last+1)
 if(last>=0){
  const tail=lines[last].split(dims).pop().replace(/^\s*(?:سم)?\s*(?:حماي[ةه]\s*جلد)?\s*[:،-]?\s*/u,'')
  if(tail)relevant.unshift(tail)
 }
 const explicit=[],possible=[]
 for(const line of relevant){
  const q=line.match(/^[«“"](.+)[»”"]$/u)
  const v=(q?q[1]:line.replace(marker,'')).trim()
  if(!v||dims.test(v)||meta.test(v)||/^(?:بدون|من غير)\s+(?:كتابه|كتابة|كلام)/u.test(v))continue
  if(q||marker.test(line))explicit.push(v)
  else if(m||last>=0)possible.push(v)
 }
 const options=explicit.length?explicit:possible
 return {text:options.length===1?options[0]:'',strip:!!m,ambiguous:options.length>1}
}
function paintCaption(ctx,label,w,h,area){
 ctx.fillStyle='#161616';ctx.textAlign='center';ctx.textBaseline='middle'
 ctx.direction=/[\u0600-\u06ff]/u.test(label)?'rtl':'ltr'
 const max=w*.91,space=h-area
 for(let size=Math.floor(Math.min(w*.068,space*.54));size>=12;size=Math.floor(size*.94)){
  ctx.font='bold '+size+'px "Segoe UI", Arial, "Segoe UI Emoji", sans-serif'
  if(ctx.measureText(label).width<=max){
   ctx.fillText(label,w/2,area+space/2);return true
  }
  if(size*2.9>space)continue
  const words=label.split(/\s+/)
  let pair=null,best=Infinity
  for(let i=1;i<words.length;i++){
   const a=words.slice(0,i).join(' '),b=words.slice(i).join(' ')
   const width=Math.max(ctx.measureText(a).width,ctx.measureText(b).width)
   if(width<=max&&width<best){best=width;pair=[a,b]}
  }
  if(pair){pair.forEach((line,i)=>ctx.fillText(line,w/2,area+space/2+(i-.5)*size*1.35));return true}
 }
 return false
}
if(typeof module!=='undefined'&&module.exports)module.exports={parseCaption}
