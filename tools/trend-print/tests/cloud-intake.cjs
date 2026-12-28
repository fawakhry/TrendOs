const {createHmac}=require('node:crypto'),assert=require('node:assert/strict')
const {receive}=require('../bridge/cloud-intake.cjs')
const cfg={appSecret:'synthetic-secret-not-real',wabaId:'TEST-WABA',phoneId:'TEST-PHONE'}
const msg={id:'wamid.mock+/=',from:'10000000000',type:'text',text:{body:'اعتمد'},context:{id:'wamid.proof+='}}
const image={id:'wamid.img',from:msg.from,type:'image',image:{id:'1234',caption:'صورة التنفيذ'}}
const payload={object:'whatsapp_business_account',entry:[{id:cfg.wabaId,changes:[{field:'messages',value:{metadata:{phone_number_id:cfg.phoneId},messages:[msg,msg,image]}}]}]}
const signed=p=>{const raw=Buffer.from(JSON.stringify(p));return [raw,'sha256='+createHmac('sha256',cfg.appSecret).update(raw).digest('hex')]}
let [raw,signature]=signed(payload)
const events=receive(raw,signature,cfg)
assert.equal(events.length,2)
assert.equal(events[0].replyTo,msg.context.id)
assert.equal(events[1].mediaId,'1234')
assert.throws(()=>receive(Buffer.concat([raw,Buffer.from(' ')]),signature,cfg),/unauthorized/)
assert.throws(()=>receive(raw,signature,{...cfg,phoneId:'other'}),/unexpected phone/)
assert.throws(()=>receive(raw,signature,{...cfg,wabaId:'other'}),/unexpected WABA/)
assert.throws(()=>receive(raw,'sha256='+'0'.repeat(64),cfg))
console.log('PASS official webhook boundary: raw-byte HMAC, WABA/phone scope, sender and message identities, reply anchors, media IDs, envelope duplicate handling')
