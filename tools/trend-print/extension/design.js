'use strict'
let visualPlan=null
const inkSets={
 neutral:['#302923','#a58654','#e5d8d3','#a7a699'],
 rose:['#58283b','#a66477','#edb8c9','#9dafa4'],
 sage:['#293e34','#75845d','#e7e6cf','#91ae90'],
 gold:['#392b18','#af802e','#f4d99c','#bba777'],
 navy:['#132943','#48628a','#cad9eb','#859baa']
}
function describeDesign(d,count){
 const frame={floral:'ورد متصل',double:'إطار مزدوج',arch:'قوس',none:'بدون إطار'}[d.frame]
 const color={neutral:'طبيعي',rose:'روز',sage:'زيتي',gold:'ذهبي',navy:'كحلي'}[d.palette]
 if(d.slots.length)return 'توزيع مقترح لـ '+d.slots.length+' صور مع الحفاظ على الأصول.'
 return [frame,color,d.upper,d.lower,count?'رسم الحروف مرتبط':''].filter(Boolean).join(' • ')
}
function applyDesign(plan,count){
 visualPlan=plan
 $('visual').hidden=false
 $('useDesign').checked=true
 $('visualSummary').textContent=describeDesign(plan,count)
 $('customBoard').hidden=$('layout').value!=='board'
 if(!$('customBoard').hidden){
  $('frameStyle').value=plan.frame
  $('palette').value=plan.palette
  $('emphasis').value=plan.emphasis
  for(const k of ['upper','lower','dateA','dateB','dedication'])if(plan[k])$(k).value=plan[k]
 }
}
function photoSlot(i,n,w,h){
 if(!visualPlan||!$('useDesign').checked||visualPlan.slots.length!==n)return null
 const s=visualPlan.slots[i]
 return {w:s.w*w/100,h:s.h*h/100,cx:(s.x+s.w/2)*w/100,cy:(s.y+s.h/2)*h/100}
}
function boardStyle(){
 if(!visualPlan||!$('useDesign').checked)return null
 return {frame:$('frameStyle').value,inks:inkSets[$('palette').value]||inkSets.neutral,emphasis:$('emphasis').value}
}
function lineFrame(g,H,style){
 if(style.frame==='none')return
 g.strokeStyle=style.inks[1]
 for(const d of [54,66]){
  g.lineWidth=d===54?3:1.3
  if(style.frame==='arch'){
   const r=500-d
   g.beginPath()
   g.moveTo(d,H-d);g.lineTo(d,r+d)
   g.arc(500,r+d,r,Math.PI,2*Math.PI)
   g.lineTo(1000-d,H-d);g.closePath();g.stroke()
  }else g.strokeRect(d,d,1000-d*2,H-d*2)
 }
}
