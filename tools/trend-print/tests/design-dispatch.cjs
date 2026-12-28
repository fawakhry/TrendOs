'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash,createHmac}=require('node:crypto'),{execFileSync}=require('node:child_process')
const {openQueue}=require('../bridge/inbox-queue.cjs')
const {prepareInbox}=require('../bridge/prepare-inbox.cjs')
const {createLocalDesigner}=require('../bridge/design-dispatch.cjs')
const root=fs.mkdtempSync(path.join(os.tmpdir(),'trend-design-')),source=path.join(root,'source'),review=path.join(root,'output')
fs.mkdirSync(source)
let now=1000
const scope={tenant:'DEMO',phoneId:'TEST-PHONE'},cfg={phoneId:scope.phoneId,wabaId:'TEST-WABA',appSecret:'synthetic-only'}
const q=openQueue(path.join(root,'queue.sqlite'),{...scope,quietMs:30000,clock:()=>now})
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
 // An unrelated media source cannot reach the renderer.
 const denied=await designer({tenant:'DEMO',id:'wrong',plan:{product:'مج',size:'20x9',notes:'عينة تجريبية',media:[]}})
 assert.equal(denied.state,'HOLD')
 console.log('PASS signed inbox → queued automatic analysis → local asset resolver → actual 300 DPI proof and print file, pending review; unrelated source rejected')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{q.close();fs.rmSync(root,{recursive:true,force:true})})
