'use strict'
// Local durable intake queue. No HTTP listener, transport send, media download,
// AI call, production folders or printer action is enabled by this module.
const {DatabaseSync}=require('node:sqlite')
const {receive}=require('./cloud-intake.cjs')
const {randomUUID}=require('node:crypto')
const scopeId=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(s)
function openQueue(file,{tenant,phoneId,quietMs=30000,clock=Date.now}){
 if(!scopeId(tenant)||!scopeId(phoneId)||!Number.isSafeInteger(quietMs)||quietMs<0)throw Error('invalid queue scope')
 const db=new DatabaseSync(file)
 db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS batches(id TEXT PRIMARY KEY,tenant TEXT NOT NULL,phone TEXT NOT NULL,peer TEXT NOT NULL,
   state TEXT NOT NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL,claim TEXT,reason TEXT,plan TEXT);
 CREATE TABLE IF NOT EXISTS incoming(tenant TEXT NOT NULL,phone TEXT NOT NULL,id TEXT NOT NULL,
   batch TEXT NOT NULL REFERENCES batches(id),ordinal INTEGER NOT NULL,event TEXT NOT NULL,
   PRIMARY KEY(tenant,phone,id));
 CREATE INDEX IF NOT EXISTS batch_peer on batches(tenant,phone,peer,updated);
 CREATE INDEX IF NOT EXISTS incoming_order on incoming(batch,ordinal);`)
 const one=(sql,...args)=>db.prepare(sql).get(...args)
 const all=(sql,...args)=>db.prepare(sql).all(...args)
 const run=(sql,...args)=>db.prepare(sql).run(...args)
 function transaction(fn){
  db.exec('BEGIN IMMEDIATE')
  try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}
 }
 function ingest(events){
  if(!Array.isArray(events))throw Error('events required')
  return transaction(()=>{
   const results=[]
   for(const e of events){
    if(!e||e.verifiedTransport!==true||e.phoneId!==phoneId||typeof e.id!=='string'||typeof e.peer!=='string'||!/^\d{5,20}$/.test(e.peer))throw Error('unverified inbound event')
    const prior=one('SELECT batch FROM incoming WHERE tenant=? AND phone=? AND id=?',tenant,phoneId,e.id)
    if(prior){results.push({id:e.id,batch:prior.batch,duplicate:true});continue}
    const now=clock()
    let active=one('SELECT * FROM batches WHERE tenant=? AND phone=? AND peer=? ORDER BY updated DESC,created DESC,rowid DESC LIMIT 1',tenant,phoneId,e.peer)
    // A message referring to an existing proof or arriving during preparation
    // needs an explicit item/revision association before another design can start.
    // Do not reroute based only on peer or create a fresh order from an approval.
    if(!active||!['COLLECTING','PROCESSING','DESIGNING','HOLD','WAIT_DETAILS','DESIGN_PENDING','REVIEW'].includes(active.state)){
      const id=randomUUID()
      const hold=!!e.replyTo||/^(?:اعتمد|اعتمدت|موافق|تمام|اطبع|إلغاء|الغاء)(?:\s|$)/.test(e.text||'')
      run('INSERT INTO batches VALUES(?,?,?,?,?,?,?,?,?,?)',id,tenant,phoneId,e.peer,hold?'HOLD':'COLLECTING',now,now,null,hold?'رد يحتاج ربط ببروفة محددة':null,null)
      active=one('SELECT * FROM batches WHERE id=?',id)
    }else if(active.state==='PROCESSING'||active.state==='DESIGNING'||active.state==='REVIEW'||active.state==='DESIGN_PENDING'){
      run('UPDATE batches SET state=?,updated=?,claim=NULL,reason=?,plan=NULL WHERE id=?','HOLD',now,'وصلت رسالة بعد بدء التجهيز؛ راجع النسخة والبند قبل الاستكمال',active.id)
    }else if(active.state==='WAIT_DETAILS'){
      const previous=active.plan?JSON.parse(active.plan):{}
      const sizeOnly=/^\s*(?:المقاس|مقاس)?\s*[0-9٠-٩]{1,3}\s*(?:[×*xXف]|في)\s*[0-9٠-٩]{1,3}\s*(?:سم)?\s*$/.test(e.text||'')
      const imageOnly=e.type==='image'&&!!e.mediaId&&!e.text
      if(!e.replyTo&&!e.needsReview&&((previous.expected==='size'&&sizeOnly)||(previous.expected==='image'&&imageOnly))){
       run('UPDATE batches SET state=?,updated=?,reason=NULL,plan=NULL WHERE id=?','COLLECTING',now,active.id)
      }else{
       run('UPDATE batches SET state=?,updated=?,reason=?,plan=NULL WHERE id=?','HOLD',now,'رسالة إضافية غير واضحة؛ راجع ارتباطها بالطلب السابق',active.id)
      }
    }else if(active.state==='COLLECTING'){
      run('UPDATE batches SET updated=? WHERE id=?',now,active.id)
    }else{
      run('UPDATE batches SET updated=? WHERE id=?',now,active.id)
    }
    const ordinal=one('SELECT COUNT(*) AS n FROM incoming WHERE batch=?',active.id).n
    run('INSERT INTO incoming VALUES(?,?,?,?,?,?)',tenant,phoneId,e.id,active.id,ordinal,JSON.stringify(e))
    results.push({id:e.id,batch:active.id,duplicate:false})
   }
   return results
  })
 }
 function ingestWebhook(raw,signature,config){
  if(config.phoneId!==phoneId)throw Error('webhook scope mismatch')
  return ingest(receive(raw,signature,config))
 }
 function claimNext(){
  return transaction(()=>{
   const now=clock(),row=one('SELECT * FROM batches WHERE tenant=? AND phone=? AND state=? AND updated<=? ORDER BY updated,rowid LIMIT 1',tenant,phoneId,'COLLECTING',now-quietMs)
   if(!row)return null
   const token=randomUUID()
   run('UPDATE batches SET state=?,claim=?,reason=NULL WHERE id=?','PROCESSING',token,row.id)
   const events=all('SELECT event FROM incoming WHERE batch=? ORDER BY ordinal',row.id).map(x=>JSON.parse(x.event))
   return {id:row.id,tenant,phoneId,peer:row.peer,claim:token,events}
  })
 }
 function claimDesignNext(){
  return transaction(()=>{
   const row=one('SELECT * FROM batches WHERE tenant=? AND phone=? AND state=? ORDER BY updated,rowid LIMIT 1',tenant,phoneId,'DESIGN_PENDING')
   if(!row)return null
   const token=randomUUID()
   run('UPDATE batches SET state=?,claim=?,reason=NULL WHERE id=?','DESIGNING',token,row.id)
   const events=all('SELECT event FROM incoming WHERE batch=? ORDER BY ordinal',row.id).map(x=>JSON.parse(x.event))
   return {id:row.id,tenant,phoneId,peer:row.peer,claim:token,events,plan:JSON.parse(row.plan),stage:'DESIGNING'}
  })
 }
 function complete(job,result){
  if(!result||!['HOLD','WAIT_DETAILS','DESIGN_PENDING','REVIEW'].includes(result.state)||typeof result.reason!=='string')throw Error('invalid preparation result')
  if(job.tenant!==tenant||job.phoneId!==phoneId)throw Error('claim scope mismatch')
  const stage=job.stage==='DESIGNING'?'DESIGNING':'PROCESSING'
  if(stage==='DESIGNING'&&!['REVIEW','HOLD'].includes(result.state))throw Error('invalid design result')
  const safePlan=result.plan===undefined?null:JSON.stringify(result.plan)
  if(safePlan&&safePlan.length>100000)throw Error('plan too large')
  return transaction(()=>run('UPDATE batches SET state=?,reason=?,plan=?,claim=NULL,updated=? WHERE id=? AND tenant=? AND phone=? AND state=? AND claim=?',
   result.state,result.reason,safePlan,clock(),job.id,tenant,phoneId,stage,job.claim).changes===1)
 }
 async function processNext(prepare){
  return processClaim(claimNext(),prepare)
 }
 async function processDesignNext(design){
  return processClaim(claimDesignNext(),design)
 }
 async function processClaim(job,prepare){
  if(!job)return null
  try{
   const result=await prepare(job)
   return {id:job.id,applied:complete(job,result),state:result.state}
  }catch{
   // Do not automatically retry a possibly billable or ambiguous call.
   return {id:job.id,applied:complete(job,{state:'HOLD',reason:'تعذر التجهيز أو نتيجته غير مؤكدة؛ مراجعة دون إعادة آلية'}),state:'HOLD'}
  }
 }
 // On single-worker startup only, confirmed interrupted claims go to Hold.
 // Never run while a prior worker could still own the same scoped claim.
 function recoverInterrupted(){
  return transaction(()=>run('UPDATE batches SET state=?,claim=NULL,reason=?,plan=NULL,updated=? WHERE tenant=? AND phone=? AND state IN (?,?)',
   'HOLD','توقف الجهاز أثناء التجهيز؛ راجع قبل الإعادة',clock(),tenant,phoneId,'PROCESSING','DESIGNING').changes)
 }
 function requeueReviewed(id){
  return transaction(()=>run('UPDATE batches SET state=?,claim=NULL,reason=NULL,plan=NULL,updated=? WHERE id=? AND tenant=? AND phone=? AND state IN (\'HOLD\',\'WAIT_DETAILS\')','COLLECTING',clock(),id,tenant,phoneId).changes===1)
 }
 function closeReviewed(id){
  return transaction(()=>run('UPDATE batches SET state=?,claim=NULL,updated=? WHERE id=? AND tenant=? AND phone=? AND state IN (\'HOLD\',\'WAIT_DETAILS\',\'REVIEW\',\'DESIGN_PENDING\')','CLOSED',clock(),id,tenant,phoneId).changes===1)
 }
 const list=()=>all('SELECT id,peer,state,reason,plan,created,updated FROM batches WHERE tenant=? AND phone=? ORDER BY created,rowid',tenant,phoneId)
 const close=()=>db.close()
 return {ingest,ingestWebhook,claimNext,claimDesignNext,complete,processNext,processDesignNext,recoverInterrupted,requeueReviewed,closeReviewed,list,close}
}
module.exports={openQueue}
