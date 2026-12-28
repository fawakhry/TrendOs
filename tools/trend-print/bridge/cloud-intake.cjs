'use strict'
// Pure transport boundary for a future official Whats Agent adapter.
// Does not access Meta, download media, persist, start a server, or send.
const {createHmac,timingSafeEqual}=require('node:crypto')
function verifySignature(raw,signature,appSecret){
 if(!Buffer.isBuffer(raw)||typeof appSecret!=='string'||!appSecret||typeof signature!=='string'||!/^sha256=[a-f0-9]{64}$/i.test(signature))return false
 const actual=createHmac('sha256',appSecret).update(raw).digest()
 const claimed=Buffer.from(signature.slice(7),'hex')
 return timingSafeEqual(actual,claimed)
}
function receive(raw,signature,{appSecret,wabaId,phoneId}){
 if(!wabaId||!phoneId||!verifySignature(raw,signature,appSecret))throw Error('unauthorized webhook')
 const payload=JSON.parse(raw.toString('utf8'))
 if(payload.object!=='whatsapp_business_account'||!Array.isArray(payload.entry))throw Error('unexpected envelope')
 const events=[],seen=new Set()
 for(const entry of payload.entry){
  if(entry.id!==wabaId||!Array.isArray(entry.changes))throw Error('unexpected WABA')
  for(const ch of entry.changes){
   if(ch.field!=='messages')continue
   const v=ch.value
   if(v?.metadata?.phone_number_id!==phoneId)throw Error('unexpected phone')
   for(const m of v.messages||[]){
    if(typeof m.id!=='string'||!/^wamid\.[A-Za-z0-9+/=_:-]+$/.test(m.id)||m.id.length>512||typeof m.from!=='string'||!/^\d{5,20}$/.test(m.from))throw Error('invalid inbound identity')
    if(seen.has(m.id))continue
    seen.add(m.id)
    const text=m.type==='text'?m.text?.body:m.type==='image'?m.image?.caption:m.type==='document'?m.document?.caption:undefined
    const media=['image','document','audio','video','sticker'].includes(m.type)?m[m.type]:null
    const mediaId=typeof media?.id==='string'&&/^\d{1,40}$/.test(media.id)?media.id:null
    events.push({id:m.id,peer:m.from,phoneId,type:m.type,text:typeof text==='string'?text:'',replyTo:typeof m.context?.id==='string'?m.context.id:null,
      mediaId,needsReview:!['text','image','document'].includes(m.type)||!!media&&!mediaId,verifiedTransport:true})
   }
  }
 }
 return events
}
module.exports={verifySignature,receive}
