const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
const ctx={chrome:{storage:{local:{}}},document:{},Date}
const read=name=>fs.readFileSync('extension/'+name+'.js','utf8')
vm.runInNewContext(['items','caption','agent-core'].map(read).join('\n')+'\n'+read('agent').split('init().catch')[0],ctx)
const a='false_1@lid_a',b='false_1@lid_b',c='false_1@lid_c',chat={keys:[a,b,c]}
assert.deepEqual([...ctx.nextIncoming(chat,a)],[b,c])
assert.deepEqual([...ctx.nextIncoming(chat,null,1,b)],[b,c])
assert.equal(ctx.nextIncoming(chat,'gone'),null)
assert.equal(ctx.nextIncoming(chat,null,4),null)
assert.equal(ctx.nextIncoming({keys:[a,'true_1@lid_b']},a).length,0)
const row={text:'عايز تابلوه مقاس ٣٠×٤٠',images:[{src:'sample'}]}
const check=(r,peer='1@lid')=>ctx.servicePlan([r],peer)
assert(check(row).auto&&check(row).ai)
assert(check({...row,text:'عايز تابلوه'}).reply.includes('المقاس')||check({...row,text:'عايز تابلوه'}).reply.includes('العرض'))
for(const r of [{...row,voice:true},{...row,review:true},{...row,missing:true},{...row,text:'عايز تابلوه مقاس 30x40 بكام؟'}]){
 assert(!check(r).auto&&!check(r).ai)
}
assert(!check(row,'2@g.us').auto&&!check(row,'2@g.us').ai)
assert.equal(ctx.propose([row]).items[0].printIds[0],2)
assert.equal(ctx.propose([{...row,images:[]},{text:'',images:row.images}]).items.length,1)
assert.equal(ctx.propose([{...row,text:'تابلوه مقاس 30x40 مرجع'}]).items.length,0)
let sent=0
const last={getAttribute:()=>a,closest:()=>null}
const main={querySelectorAll:()=>[last],querySelector:q=>q.includes('header')?{getAttribute:()=> 'demo'}:{isConnected:true,textContent:''}}
ctx.document={querySelector:q=>q==='#main'?main:null,hasFocus:()=>false,execCommand:()=>sent++}
ctx.location={origin:'https://web.whatsapp.com'}
assert.equal(ctx.sendReceipt('1@lid',b,'demo','mock'),false)
assert.equal(ctx.sendReceipt('1@lid',a,'other','mock'),false)
assert.equal(sent,0)
console.log('PASS new messages, burst growth, missing cursor, outgoing exclusion, receipt eligibility, local preview plan, identity change')
;(async()=>{
 let usage=null,calls=0,receipts=0
 const data={}
 Object.assign(ctx.chrome.storage.local,{
  get:async()=>({...data,usage}),
  set:async v=>{Object.assign(data,v);if(v.usage)usage=v.usage},
  remove:async k=>{delete data[k]}
 })
 ctx.chrome.runtime={sendNativeMessage:async()=>{calls++;return {ok:false}}}
 ctx.Image=class{async decode(){this.width=100;this.height=100}}
 ctx.document.createElement=()=>({getContext:()=>({drawImage(){}}),toDataURL:()=>''})
 const seen=new Map()
 seen.getAll=()=>[...seen.values()]
 ctx.store=async(mode,fn)=>fn(seen)
 seen.put=job=>seen.set(job.id,job)
 ctx.addCard=()=>{}
 ctx.frameFor=async()=>({contentWindow:{incomingPreview:async()=>null},remove(){}})
 ctx.snapshot=()=>{}
 ctx.run=async(_,fn)=>{if(fn===ctx.sendReceipt){receipts++;return true}return {code:'OK',rows:[row]}}
 const config={ai:true,reply:true,limit:1}
 const client={peer:'1@lid',title:'demo'}
 for(const id of [a,a,b])await ctx.capture(1,client,[id],config,()=>true)
 assert.equal(calls,1);assert.equal(receipts,1);assert.equal(seen.size,2)
 await ctx.capture(1,client,[c],config,()=>false).catch(()=>{})
 assert.equal(seen.size,2)
 console.log('PASS one daily analysis attempt including failure, one receipt per contact, duplicate and stop handling')
})()
const prev={service:{label:'ناقص المقاس'},rows:[{...row,text:'عايز تابلوه'}],peer:'1@lid',time:100}
const size=[{text:'٣٠×٤٠',images:[]}]
assert(ctx.followup(prev,size,'1@lid',500)[0].text.includes('٣٠×٤٠'))
assert.equal(ctx.followup(prev,size,'2@lid',500),null)
assert.equal(ctx.followup(prev,size,'1@lid',1000000),null)
console.log('PASS size follow-up in same chat, expiration and peer isolation')
