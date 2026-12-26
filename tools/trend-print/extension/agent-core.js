'use strict'
// Executed in the WhatsApp isolated world. No private WhatsApp APIs.
function inspectInbox(action,expected){
 if(location.origin!=='https://web.whatsapp.com')return {error:'origin'}
 const side=document.querySelector('#pane-side'),main=document.querySelector('#main')
 if(!side)return {error:'login'}
 const title=main?.querySelector('header span[title]')?.getAttribute('title')?.trim()
 const ids=Array.from(main?.querySelectorAll('[data-id^="false_"],[data-id^="true_"]')||[]).filter(n=>!n.closest('header,footer,[data-testid="quoted-message"]')).map(n=>n.getAttribute('data-id'))
 const keys=[...new Set(ids)]
 const peer=keys.at(-1)?.split('_')[1]
 const ok=title&&/^[0-9-]+@(?:c\.us|lid|s\.whatsapp\.net|g\.us)$/.test(peer)&&keys.every(k=>k.split('_')[1]===peer)
 const editor=main?.querySelector('footer [contenteditable="true"]')
 const blocked=!!(main&&!ok||document.querySelector('[role="dialog"],[data-testid="media-preview"]')||editor?.textContent.trim()||document.hasFocus()&&document.activeElement?.isContentEditable)
 const result={chat:ok?{title,peer,keys}:null,blocked}
 if(action==='inspect'||blocked)return result
 const candidates=[]
 for(const badge of side.querySelectorAll('[aria-label*="غير مقروء"],[aria-label*="unread" i]')){
  const row=badge.closest('[role="row"],[role="listitem"],[data-testid="cell-frame-container"]')
  const name=row?.querySelector('span[title]')?.getAttribute('title')?.trim()
  const n=Number((badge.getAttribute('aria-label')||'').replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).match(/\d+/)?.[0])
  if(!name||name===title||!Number.isInteger(n)||n<1||n>35||!row.getClientRects().length)continue
  candidates.push({name,n,row})
 }
 const pick=candidates.find(p=>candidates.filter(q=>q.name===p.name).length===1)
 if(!pick)return result
 result.pick={title:pick.name,n:pick.n}
 if(action==='open'&&expected.title===pick.name&&expected.n===pick.n&&expected.tail===keys.at(-1)){
  const target=pick.row.querySelector('span[title]')
  target.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0,buttons:1}))
  target.click()
  result.opened=true
 }
 return result
}
function nextIncoming(chat,tail,n,first){
 if(first){
  const pos=chat?.keys.indexOf(first)??-1
  if(pos<0)return null
  const rest=chat.keys.slice(pos)
  return rest.length<=35&&rest.every(k=>k.startsWith('false_'))?rest:null
 }
 if(!chat)return null
 if(n){
  const keys=chat.keys.slice(-n)
  return keys.length===n&&keys.every(k=>k.startsWith('false_'))?keys:null
 }
 const pos=chat.keys.indexOf(tail)
 if(pos<0)return null
 const next=chat.keys.slice(pos+1).filter(k=>k.startsWith('false_'))
 if(next.length&&next.at(-1)!==chat.keys.at(-1))return null
 if(next.length>35||next.some(k=>!k.startsWith('false_')))return null
 return next
}
// Supported stock sizes in the current renderer; unknown dimensions require review.
function agentPrintSize(size){
 return ['21x9','20x9','4x6','7x10','10x15','15x21','20x30','30x40','40x50','50x60','50x70','60x90'].includes(size)
}
function referenceRequest(text){
 return /مثال|مرجع|نموذج|زي\s+(?:دي|ده|الصوره|الصورة|التصميم|الشكل)|نفس\s+(?:الشكل|التصميم|الصورة|الصوره)|أماكن الصور|اماكن الصور|مكان الصور/.test(text)
}
function agentCaption(text){
 const parsed=parseCaption(text).text
 // Layout and photo-retouch commands are not artwork text.
 return /^(?:بدون|من غير|مع|خلفي[هة]|ارضية|أرضية|جودة|الجودة|الوان|الألوان|بجودة|بدقة|استروك|ستروك|حافظ|حفاظ|ظبط|زبط|عدل|شيل|قص|تفريغ)(?:\s|$)|تغيير ملامح|نفس التصميم|زي الصورة/.test(parsed)?'':parsed
}
function servicePlan(rows,peer){
 const text=rows.map(r=>r.text).join('\n'),images=rows.flatMap(r=>r.images)
 const normalized=text.replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c))
 const requestedSizes=[...new Set(Array.from(normalized.matchAll(/(\d{1,3})\s*(?:[×*xXف]|في)\s*(\d{1,3})/g),m=>m[1]+'x'+m[2]))]
 const unsupported=requestedSizes.some(s=>!agentPrintSize(s))
 const tags=rows.map(r=>classify(r.text))
 const dimensions=/[0-9٠-٩]+\s*(?:[×*xXف]|في)\s*[0-9٠-٩]+/.test(text)
 const product=tags.some(t=>/^(تابلوه|مج|بصمة|صور|استيكر|شهادة|كارت) •/.test(t))
 const unclear=rows.some(r=>r.review||r.voice||r.missing)||/@g\.us$/.test(peer)
 const special=/وقف|متبعتش|ما تبعتش|مش عاوز|الغاء|إلغا|تغيير|تعديل|فلوس|عربون|تكلفة|فودافون|شكوى|غلط|خصم|تحويل|دفع|سعر|شكرا|شكرًا|إلغاء|الغاء|الغي|وقف|تعديل|غيري|غيّر|اعتمد|شكوى|مشكلة|مش عايز|استلام|بكام|سعر|ميعاد|تسليم|ينفع|[؟?]|ليزر|تطريز|حفر|مكبس|رسالة تلقائية|رد تلقائي/.test(text)
 const safe=!unsupported&&!rows.some(r=>r.fallback)&&!unclear&&!special&&product&&/(عايز|عاوز|محتاج|اطبع|طباعة|ممكن تعمل|اعمل|أعمل|مقاس)/.test(text)
 const missingPhoto=!images.length&&/(تابلو|طابلو|مج)/.test(text)&&!/(بدون صور|من غير صور|كتابة فقط)/.test(text)
 const ask='أهلًا بحضرتك في مطبعجي ❤️ ممكن توضح العرض والطول بالسنتيمتر عشان نجهز البروفة؟'
 const received='أهلًا بحضرتك في مطبعجي ❤️ وصلتنا تفاصيل طلب الطباعة للمراجعة. هنستنى موافقتك على البروفة قبل الطباعة.'
 const reply=unclear?'':special?'أهلًا بحضرتك، هنراجع رسالتك ونرد عليك.':!product?'أهلًا بحضرتك في مطبعجي، تحب تطبع إيه وبأي مقاس؟':!dimensions?ask:missingPhoto?'ممكن تبعت الصور الأصلية المطلوبة للطباعة بأعلى جودة؟':received
 return {tags,dimensions,product,reply,auto:safe&&(!dimensions||!missingPhoto)&&tags.filter(t=>t.includes(' • ')&&!t.startsWith('مراجعة')).length===1,ai:!unsupported&&!unclear&&!special&&product&&dimensions&&images.length<=12&&images.length>0,
 label:unclear?'مراجعة المرسل أو المرفقات':unsupported?'مقاس غير مدعوم • مراجعة':special?'خدمة عملاء • مراجعة':!product?'استفسار أو تكملة طلب':!dimensions?'ناقص المقاس':missingPhoto?'راجع الصور المطلوبة':'طلب طباعة'}
}
function sendReceipt(peer,tail,title,text){
 const main=document.querySelector('#main')
 const editor=main?.querySelector('footer [contenteditable="true"]')
 function valid(){
  const last=Array.from(main?.querySelectorAll('[data-id^="false_"],[data-id^="true_"]')||[]).filter(n=>!n.closest('header,footer,[data-testid="quoted-message"]')).at(-1)?.getAttribute('data-id')
  return location.origin==='https://web.whatsapp.com'&&editor?.isConnected&&document.querySelector('#main')===main&&main.querySelector('header span[title]')?.getAttribute('title')?.trim()===title&&last===tail&&last.startsWith('false_'+peer+'_')&&!peer.endsWith('@g.us')&&!document.querySelector('[role="dialog"],[data-testid="media-preview"],footer [data-testid="quoted-message"]')
 }
 if(!valid()||editor.textContent.trim()||document.hasFocus()&&document.activeElement?.isContentEditable)return false
 editor.focus()
 if(!valid()||document.activeElement!==editor||editor.textContent.trim())return false
 if(!document.execCommand('insertText',false,text))return false
 return new Promise(resolve=>setTimeout(()=>{
  const button=main.querySelector('footer [data-icon="send"],footer [data-icon="wds-ic-send-filled"]')?.closest('button,[role="button"]')
  if(!valid()||document.activeElement!==editor||editor.textContent.trim()!==text||!button||button.disabled)return resolve(false)
  button.click();editor.blur();resolve(true)
 },400))
}
function followup(previous,rows,peer,now){
 if(!previous||previous.peer!==peer||now-previous.time>900000||previous.service.label!=='ناقص المقاس'||rows.length!==1||peer.endsWith('@g.us'))return null
 const row=rows[0]
 if(row.review||row.voice||row.missing||row.images.length||!/^\s*(?:المقاس|مقاس)?\s*[0-9٠-٩]{1,3}\s*(?:[×*xXف]|في)\s*[0-9٠-٩]{1,3}\s*(?:سم)?\s*$/.test(row.text))return null
 const base=previous.rows.filter(r=>/^(مج|تابلوه|صور|بصمة) •/.test(classify(r.text)))
 if(base.length!==1)return null
 return previous.rows.map(r=>r===base[0]?{...r,text:r.text+'\n'+row.text}:r)
}

