'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHmac}=require('node:crypto')
const {openQueue}=require('../bridge/inbox-queue.cjs')
const {prepareInbox,startLocalWorker}=require('../bridge/prepare-inbox.cjs')
const root=fs.mkdtempSync(path.join(os.tmpdir(),'trend-inbox-test-')),file=path.join(root,'queue.sqlite')
const scope={tenant:'DEMO',phoneId:'TEST-PHONE'},cfg={phoneId:scope.phoneId,wabaId:'TEST-WABA',appSecret:'synthetic-only'}
let now=1000
const settings={...scope,quietMs:30000,clock:()=>now}
let queue=openQueue(file,settings)
const msg=(id,from,body)=>({id:'wamid.'+id,from,type:'text',text:{body}})
const pic=(id,from,media)=>({id:'wamid.'+id,from,type:'image',image:{id:media}})
function send(messages){
 const body=Buffer.from(JSON.stringify({object:'whatsapp_business_account',entry:[{id:cfg.wabaId,changes:[{field:'messages',value:{metadata:{phone_number_id:cfg.phoneId},messages}}]}]}))
 const sig='sha256='+createHmac('sha256',cfg.appSecret).update(body).digest('hex')
 return queue.ingestWebhook(body,sig,cfg)
}
async function main(){
 const p1='10000000001',p2='10000000002'
 const a=msg('a',p1,'عاوز مج'),b=pic('b',p1,'111'),c=msg('c',p2,'عاوز تابلوه 30×40')
 const first=send([a,b,c])
 assert(first[0].batch===first[1].batch);assert(first[2].batch!==first[0].batch)
 assert(send([a]).every(e=>e.duplicate))
 now=30999;assert.equal(queue.claimNext(),null)
 now=31000;await queue.processNext(prepareInbox);await queue.processNext(prepareInbox)
 let all=queue.list();assert.equal(all[0].state,'WAIT_DETAILS');assert.equal(JSON.parse(all[0].plan).expected,'size')
 assert.equal(all[1].state,'WAIT_DETAILS');assert.equal(JSON.parse(all[1].plan).expected,'image')
 // Same customer's separate messages are joined only for the expected missing field.
 now=32000;send([msg('d',p1,'20×9'),pic('e',p2,'222')])
 queue.close();queue=openQueue(file,settings)
 assert(queue.list().every(r=>r.state==='COLLECTING'))
 now=62000;await queue.processNext(prepareInbox);await queue.processNext(prepareInbox)
 all=queue.list();assert(all.every(r=>r.state==='DESIGN_PENDING'))
 const plan1=JSON.parse(all[0].plan),plan2=JSON.parse(all[1].plan)
 assert.equal(plan1.product,'مج');assert.equal(plan1.size,'20x9');assert.equal(plan1.media[0].mediaId,'111')
 assert.equal(plan2.product,'تابلوه');assert.equal(plan2.media[0].mediaId,'222')
 assert.equal(plan1.media[0].role,'UNRESOLVED')
 // Isolate tenants, even if provider message IDs and phone are equal in the synthetic test.
 const other=openQueue(file,{...settings,tenant:'OTHER'});assert.equal(other.list().length,0);other.close()
 // A message after preparation invalidates the old result, not a silent second order.
 now=63000;send([msg('f',p1,'تمام بس عدل الاسم')]);assert.equal(queue.list()[0].state,'HOLD')
 assert.equal(queue.list()[0].plan,null);assert.equal(queue.closeReviewed(first[0].batch),true)
 // Interrupted pending claims survive database restart; an ambiguous side effect goes to Hold.
 const p3='10000000003';now=70000;send([msg('g',p3,'عاوز مج 20×9'),pic('h',p3,'333')])
 now=100000;const claim=queue.claimNext();assert.equal(claim.peer,p3);queue.close()
 queue=openQueue(file,settings);assert.equal(queue.recoverInterrupted(),1);assert.equal(queue.list().find(x=>x.peer===p3).state,'HOLD')
 assert.equal(queue.complete(claim,{state:'REVIEW',reason:'stale completion'}),false)
 assert.equal(queue.requeueReviewed(claim.id),true);now=130000
 await queue.processNext(async job=>{send([msg('i',p3,'تعديل على الطلب')]);return {state:'REVIEW',reason:'must not publish a stale claim'}})
 assert.equal(queue.list().find(x=>x.peer===p3).state,'HOLD')
 // Actual timer starts the local worker without a manual process call.
 const p4='10000000004';now=140000;const [queued]=send([msg('j',p4,'عاوز تابلوه 30×40'),pic('k',p4,'444')]);now=170000
 let worker,cleanup
 await new Promise((resolve,reject)=>{
  cleanup=setTimeout(()=>{worker?.stop();reject(Error('worker timeout'))},2000)
  worker=startLocalWorker(queue,{intervalMs:10,onResult:r=>{if(r.id===queued.batch){clearTimeout(cleanup);resolve()}}})
 })
 worker.stop()
 assert.equal(queue.list().find(x=>x.id===queued.batch).state,'DESIGN_PENDING')
 assert.equal(send([msg('j',p4,'عاوز تابلوه 30×40')])[0].duplicate,true)
 console.log('PASS signed intake, durable idempotency, quiet window, missing size/image follow-up, isolation, stale claim, restart recovery, and automatic worker scheduling')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{queue.close();fs.rmSync(root,{recursive:true,force:true})})
