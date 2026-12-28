'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash,createHmac}=require('node:crypto'),{execFileSync}=require('node:child_process')
const {openQueue}=require('../bridge/inbox-queue.cjs')
const {prepareInbox}=require('../bridge/prepare-inbox.cjs')
const {createLocalDesigner}=require('../bridge/design-dispatch.cjs')
const {openDailySandbox}=require('../bridge/daily-workflow.cjs')
const root=fs.mkdtempSync(path.join(os.tmpdir(),'trend-design-')),source=path.join(root,'source'),review=path.join(root,'output')
fs.mkdirSync(source)
let now=1000
const scope={tenant:'DEMO',phoneId:'TEST-PHONE'},cfg={phoneId:scope.phoneId,wabaId:'TEST-WABA',appSecret:'synthetic-only'}
const queueFile=path.join(root,'queue.sqlite'),settings={...scope,quietMs:30000,clock:()=>now}
let q=openQueue(queueFile,settings)
function send(messages){
 const raw=Buffer.from(JSON.stringify({object:'whatsapp_business_account',entry:[{id:cfg.wabaId,changes:[{field:'messages',value:{metadata:{phone_number_id:cfg.phoneId},messages}}]}]}))
 return q.ingestWebhook(raw,'sha256='+createHmac('sha256',cfg.appSecret).update(raw).digest('hex'),cfg)
}
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
async function main(){
 const original=path.join(source,'original.png')
 execFileSync('python3',['-c',"from PIL import Image,ImageDraw;import sys;im=Image.new('RGB',(1600,1600),'#284e67');d=ImageDraw.Draw(im);d.ellipse((200,200,1400,1400),fill='#efd2a0');im.save(sys.argv[1])",original])
 const peer='10000000001',msg={id:'wamid.txt',from:peer,type:'text',text:{body:'عاوز مج 20×9\nعينة تجريبية'}},pic={id:'wamid.img',from:peer,type:'image',image:{id:'1234'}}
 const [{batch}]=send([msg,pic])
 now=31000;await q.processNext(prepareInbox);assert.equal(q.list()[0].state,'DESIGN_PENDING')
 const designer=createLocalDesigner({sourceRoot:source,reviewRoot:review,resolveAssets:async job=>({
  layoutVerified:true, caption:'عينة تجريبية',captionVerified:true,
  assets:[{role:'print',message_id:job.plan.media[0].messageId,file:'original.png',sha256:sha(original)}]
 })})
 const done=await q.processDesignNext(designer);assert(done.applied);assert.equal(done.state,'REVIEW')
 const saved=q.list()[0];assert.equal(saved.state,'REVIEW')
 const m=JSON.parse(saved.plan).render
 assert.deepEqual(m.pixels,[2362,1063]);assert.equal(m.dpi,300)
 const directory=path.join(review,'Review',scope.tenant,batch,'v1')
 assert.equal(sha(path.join(directory,'print.png')),m.print_sha256)
 assert.equal(sha(path.join(directory,'proof.jpg')),m.proof_sha256)
 assert.equal(m.approval,null);assert(!fs.existsSync(path.join(review,'Ready')))
 assert.equal(await q.processDesignNext(designer),null)
 // No candidate is available before exact customer approval.
 const printPath=path.join(directory,'print.png'),proofId='wamid.outbound1'
 const daily=openDailySandbox(path.join(root,'daily'),{tenant:scope.tenant,queue:{getPrintCandidate:(...args)=>q.getPrintCandidate(...args),list:()=>q.list()},reviewRoot:review})
 const stage=()=>daily.stage({day:'2027-01-01',route:'sublimationPress',orderId:batch})
 assert.equal(stage().state,'HOLD')
 const receipt={messageId:proofId,peer,version:1,proofHash:m.proof_sha256,verifiedTransport:true}
 assert.equal(q.getPrintCandidate(batch,review),null)
 assert.equal(q.recordProofSent(batch,{...receipt,proofHash:'0'.repeat(64)}),false)
 assert.equal(q.recordProofSent(batch,{...receipt,verifiedTransport:false}),false)
 assert.equal(q.recordProofSent(batch,receipt),true)
 assert.equal(q.recordProofSent(batch,receipt),false)
 assert.equal(q.list()[0].state,'AWAITING_APPROVAL')
 const reply=(id,from,body,to)=>({id:'wamid.'+id,from,type:'text',text:{body},context:{id:to}})
 send([reply('other','10000000002','اعتمد',proofId)])
 assert.equal(q.list().find(r=>r.id===batch).state,'AWAITING_APPROVAL')
 q.close();q=openQueue(queueFile,settings)
 const [accepted]=send([reply('approval',peer,'تمام اطبع',proofId)])
 assert.equal(accepted.batch,batch)
 assert.equal(q.list().find(r=>r.id===batch).state,'READY')
 assert.equal(send([reply('approval',peer,'تمام اطبع',proofId)])[0].duplicate,true)
 q.close();q=openQueue(queueFile,settings)
 const candidate=q.getPrintCandidate(batch,review)
 assert.equal(candidate.orderId,batch);assert.equal(candidate.approvalEvent,'wamid.approval')
 assert.equal(candidate.mode,'OFFLINE_ONLY');assert.equal(candidate.version,1)
 assert.equal(candidate.printSha256,m.print_sha256)
 assert.deepEqual(candidate.bytes,fs.readFileSync(printPath))
 assert(!candidate.bytes.equals(fs.readFileSync(path.join(directory,'proof.jpg'))))
 const staged=stage();assert.equal(staged.state,'READY');assert.deepEqual(fs.readFileSync(path.join(staged.path,'print.png')),candidate.bytes)
 // Tampering removes readiness. Old approval cannot revive the order.
 fs.appendFileSync(printPath,'tamper')
 assert.equal(q.getPrintCandidate(batch,review),null)
 assert.equal(q.list().find(r=>r.id===batch).state,'HOLD')
 assert.equal(stage().state,'HOLD');assert.equal(daily.rollover('2027-01-01','2027-01-02').moved[0].state,'HOLD')
 send([reply('oldapproval',peer,'اعتمد',proofId)])
 assert.equal(q.getPrintCandidate(batch,review),null)
 // Independent customer: approval then later change revokes candidate.
 const peer2='10000000003'
 const [{batch:second}]=send([{...msg,id:'wamid.txt2',from:peer2},{...pic,id:'wamid.img2',from:peer2}])
 now+=30000;await q.processNext(prepareInbox);await q.processDesignNext(designer)
 const m2=JSON.parse(q.list().find(r=>r.id===second).plan).render
 assert(q.recordProofSent(second,{...receipt,messageId:'wamid.outbound2',peer:peer2,proofHash:m2.proof_sha256}))
 send([reply('approval2',peer2,'اعتمد','wamid.outbound2')]);assert(q.getPrintCandidate(second,review))
 send([{id:'wamid.change2',from:peer2,type:'text',text:{body:'عدل الاسم'}}])
 assert.equal(q.getPrintCandidate(second,review),null)
 assert.equal(q.list().find(r=>r.id===second).state,'HOLD')
 assert(!fs.existsSync(path.join(review,'Ready')))
 console.log('PASS one durable order ID through signed intake, real design/300 DPI proof, synthetic delivery receipt, exact peer/version approval, restart, local print candidate; duplicates, wrong peer, tampering and revisions rejected')

}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{q.close();fs.rmSync(root,{recursive:true,force:true})})
