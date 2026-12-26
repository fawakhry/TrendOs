// Serialized into the original WhatsApp tab. Never search or resolve recipients by name.
async function deliverProof(target,src){
 const main=document.querySelector('#main')
 if(!main)return 'chat'
 const same=()=>{
  if(document.querySelector('#main')!==main)return false
  const header=main.querySelector('header')
  const name=(header?.querySelector('[data-testid="conversation-info-header-chat-title"],span[title]')?.getAttribute('title')||header?.innerText||header?.textContent||'').trim().split('\n')[0].slice(0,120)
  const key=Array.from(main.querySelectorAll('[data-id^="false_"]')).filter(n=>!n.closest('[data-testid="quoted-message"]')).at(-1)?.getAttribute('data-id')
  return /^false_\d+@(?:c\.us|s\.whatsapp\.net|lid)_/.test(key)&&key===target.anchor&&name===target.title
 }
 if(!same())return 'chat'
 const editor=main.querySelector('footer [contenteditable="true"]')
 const modal='[role="dialog"],[data-testid="media-editor"],[data-testid="media-preview"]'
 if(!editor||editor.textContent.trim()||document.querySelector(modal)||main.querySelector('footer [data-testid="quoted-message"]'))return 'busy'
 const proof=new Image();proof.src=src;await proof.decode()
 const transfer=new DataTransfer()
 transfer.items.add(new File([Uint8Array.from(atob(src.split(',')[1]),x=>x.charCodeAt(0))],'proof.png',{type:'image/png'}))
 editor.focus()
 if(!same()||!editor.isConnected||editor.textContent.trim()||document.querySelector(modal))return 'chat'
 editor.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:transfer}))
 // A staged image may be sent manually if WhatsApp changes its editor.
 for(let i=0;i<32;i++){
  await new Promise(resolve=>setTimeout(resolve,150))
  if(!same())return 'staged'
  const send=[...document.querySelectorAll('[data-icon="send"],[data-icon="wds-ic-send-filled"]')].filter(n=>n.closest(modal)&&n.getClientRects().length)
  if(send.length!==1)continue
  const panel=send[0].closest(modal),button=send[0].closest('button,[role="button"]')
  if(!button||!panel.contains(button)||panel.querySelector('video,canvas')||[...panel.querySelectorAll('[contenteditable="true"]')].some(n=>n.textContent.trim()))continue
  const imgs=[...panel.querySelectorAll('img')].filter(n=>n.naturalWidth>48||n.naturalHeight>48)
  if(imgs.length!==1||imgs[0].naturalWidth!==proof.width||imgs[0].naturalHeight!==proof.height)continue
  const cv=document.createElement('canvas');cv.width=proof.width;cv.height=proof.height
  const ctx=cv.getContext('2d')
  try{
   ctx.drawImage(imgs[0],0,0)
   const a=ctx.getImageData(0,0,cv.width,cv.height).data
   ctx.drawImage(proof,0,0)
   const b=ctx.getImageData(0,0,cv.width,cv.height).data
   if(!a.every((v,j)=>v===b[j]))return 'staged'
  }catch{return 'staged'}
  if(!same()||!button.isConnected||button.disabled)return 'staged'
  button.click()
  return 'clicked'
 }
 return 'staged'
}
function setDestination(target){
 const button=$('sendProof')
 button.hidden=false
 let inFlight=false
 button.onclick=async()=>{
  if(c.hidden||inFlight||!$('job').value.startsWith(target.order+'-P'))return
  const version=ver
  if(!confirm('راجعت البروفة والحروف والأسماء والمقاس، وتأكدت أن شات «'+target.title+'» يخص '+version+'؟ إرسال هذه البروفة للعميل الآن؟'))return
  inFlight=true;button.disabled=true
  const status=$('sent')
  status.textContent='جارٍ التحقق من الشات والبروفة…'
  try{
   const p=preview(),sheet=document.createElement('canvas')
   sheet.width=Math.max(840,p.width);sheet.height=p.height+96
   const ctx=sheet.getContext('2d')
   ctx.fillStyle='#fff';ctx.fillRect(0,0,sheet.width,sheet.height);ctx.drawImage(p,(sheet.width-p.width)/2,0)
   ctx.fillStyle='#07584d';ctx.font='bold 24px Arial';ctx.textAlign='center'
   ctx.fillText('بروفة للمراجعة • '+version,sheet.width/2,p.height+31)
   ctx.fillText('راجع التصميم والمقاس ورد على الصورة بكلمة اعتمد أو اكتب التعديل المطلوب',sheet.width/2,p.height+70,sheet.width-35)
   const [res]=await chrome.scripting.executeScript({target:{tabId:target.tabId},func:deliverProof,args:[target,sheet.toDataURL('image/png')]})
   if(ver!==version||c.hidden)return
   status.textContent=({chat:'تغيّر الشات أو آخر رسالة. لم يتم الإرسال.',busy:'فيه مسودة أو نافذة مفتوحة في واتساب. لم يتم الإرسال.',clicked:'تم الضغط على إرسال. راجع وصول البروفة في واتساب.',staged:'راجع واتساب. لو البروفة ظهرت في المعاينة أرسلها يدويًا، وإلا استخدم نسخ البروفة.'})[res?.result]||'راجع واتساب قبل أي محاولة أخرى.'
   if(['chat','busy'].includes(res?.result))button.disabled=false
  }catch{status.textContent='تعذر التأكد من الإرسال. راجع واتساب قبل إعادة المحاولة.'}
  finally{inFlight=false}
 }
}
