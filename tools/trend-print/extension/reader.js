// Runs in an isolated world only when the operator requests a snapshot.
function snapshot(watch=null){
 const empty=code=>({code,rows:[]})
 if(location.origin!=='https://web.whatsapp.com')return empty('WA0')
 const main=document.querySelector('#main')||document.querySelector('[data-testid="conversation-panel-wrapper"]')||document.querySelector('[data-testid="conversation-panel-messages"]')||document.querySelector('[role="main"]')
 if(!main)return empty('WA1')
 const header=main.querySelector('header')||main.closest('[data-testid="conversation-panel-wrapper"]')?.querySelector('header')
 const title=(header?.querySelector('[data-testid="conversation-info-header-chat-title"],span[title]')?.getAttribute('title')||header?.innerText||header?.textContent||'').trim().split('\n')[0].slice(0,120)
 let inbound=null
 if(watch){
  if(!title||main.id!=='main'||title!==watch.title)return empty('identity')
  const entries=Array.from(main.querySelectorAll('[data-id^="false_"],[data-id^="true_"]')).filter(n=>!n.closest('header,footer,[data-testid="quoted-message"]'))
  const index=new Map(entries.map(n=>[n.getAttribute('data-id'),n]))
  const keys=[...index.keys()]
  if(keys.some(k=>k.split('_')[1]!==watch.peer))return empty('changed')
  if(!watch.ids.length||watch.ids.length>35||keys.at(-1)!==watch.ids.at(-1)||watch.ids.some(k=>!k.startsWith('false_')||!index.has(k)))return empty('gap')
  inbound=watch.ids.map(id=>index.get(id))
 }
 const nodes=inbound||Array.from(main.querySelectorAll('.message-in,.message-out,[data-id^="false_"],[data-id^="true_"],[data-testid="msg-container"],[data-pre-plain-text]'))
 if(!nodes.length)return empty('WA2')
 const unique=new Map()
 let out=0
 for(const node of nodes){
  if(node.closest('header,footer,[data-testid="quoted-message"],[data-testid="chat-list"]'))continue
  const el=node.closest('.message-in,.message-out')||node.closest('[data-id^="false_"],[data-id^="true_"]')||node.closest('[data-testid="msg-container"]')||node
  if(el.closest('header,footer,[data-testid="quoted-message"],[data-testid="chat-list"]'))continue
  if(el.closest('.message-out,[data-id^="true_"]')||el.querySelector('.message-out,[data-icon="msg-check"],[data-icon="msg-dblcheck"],[data-icon="msg-time"]')){out++;continue}
  const incoming=el.closest('.message-in,[data-id^="false_"]')||el.querySelector('.message-in')
  unique.set(el.querySelector('.message-in')||el,!incoming)
 }
 if(!unique.size)return empty(out?'WA4':'WA2')
 const sel='.selectable-text,[data-testid="msg-text"],[data-testid="selectable-text"],[data-pre-plain-text] [dir="auto"]'
 let total=0
 function readText(t){
  if(!t.cloneNode||!t.querySelector('img[alt]'))return (t.innerText||t.textContent||'').trim()
  const copy=t.cloneNode(true)
  for(const img of copy.querySelectorAll('img[alt]')){
   const alt=img.getAttribute('alt')||''
   img.replaceWith(alt.length<32&&/\p{Extended_Pictographic}/u.test(alt)?alt:'')
  }
  for(const br of copy.querySelectorAll('br'))br.replaceWith('\n')
  for(const line of copy.querySelectorAll('div,p'))line.append('\n')
  return copy.textContent.trim()
 }
 const rows=[...unique].slice(-35).map(([el,review])=>{
  const candidates=Array.from(el.querySelectorAll(sel)).filter(t=>!t.closest('header,footer,[data-testid="quoted-message"],[data-testid="msg-meta"]'))
  let text=candidates.filter(t=>!candidates.some(other=>other!==t&&other.contains(t))).map(readText).filter(Boolean).join('\n').slice(0,2500)
  const fallback=!text
  if(!text){
   const body=el.matches?.('[data-pre-plain-text]')?el:el.querySelector('[data-pre-plain-text]')||(el.matches?.('[data-testid="msg-container"]')?el:null)
   if(body&&!body.querySelector('[data-testid="quoted-message"]')){
    text=readText(body).slice(0,2500)
    if(text)review=true
   }
  }
  const stamp=(el.matches?.('[data-pre-plain-text]')?el:el.querySelector('[data-pre-plain-text]'))?.getAttribute('data-pre-plain-text')?.slice(0,100)||''
  const images=[]
  let missing=false
  for(const img of el.querySelectorAll('img')){
   if(img.closest('[data-testid="quoted-message"],[data-testid="avatar"],header,footer'))continue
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
  const voice=!!el.querySelector('audio,[data-icon="audio-play"],[data-icon="ptt-play"],[data-testid="audio-play"]')
  if(watch&&(!text&&!images.length&&!voice||el.querySelector('[data-icon="document"],[data-icon="media-download"]')||Array.from(el.querySelectorAll('img')).some(i=>!i.complete&&!i.alt)))missing=true
  return {text,stamp,images,missing,review,voice,fallback}
 }).filter(r=>r.text||r.images.length||r.missing||r.voice)
 const anchor=Array.from(main.querySelectorAll('[data-id^="false_"]')).filter(n=>!n.closest('[data-testid="quoted-message"]')).at(-1)?.getAttribute?.('data-id')
 if(watch&&rows.length!==inbound.length)return empty('gap')
 return {title,anchor,rows,code:rows.length?'OK':([...unique.values()].some(Boolean)?'WA3':'WA5'),count:unique.size}
}
