'use strict'
// Local durable intake queue. No HTTP listener, transport send, media download,
// AI call, production folders or printer action is enabled by this module.
const {DatabaseSync}=require('node:sqlite')
const {receive}=require('./cloud-intake.cjs')
const {randomUUID}=require('node:crypto')
const {exactApproval,hash}=require('./approval-workflow.cjs')
const fs=require('node:fs'),path=require('node:path')
const validHash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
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
 CREATE TABLE IF NOT EXISTS design_versions(batch TEXT PRIMARY KEY REFERENCES batches(id),version INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS proof_receipts(tenant TEXT NOT NULL,phone TEXT NOT NULL,message TEXT NOT NULL,
   batch TEXT NOT NULL REFERENCES batches(id),version INTEGER NOT NULL,proof_hash TEXT NOT NULL,
   print_hash TEXT NOT NULL,approval_event TEXT,PRIMARY KEY(tenant,phone,message),UNIQUE(batch,version));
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
    // Only an exact reply to a verified delivery receipt for the same peer
    // can advance the same durable order. Historical receipts stay for routing.
    const receipt=e.replyTo&&one('SELECT r.*,b.peer,b.state,b.plan FROM proof_receipts r JOIN batches b ON b.id=r.batch WHERE r.tenant=? AND r.phone=? AND r.message=?',tenant,phoneId,e.replyTo)
    if(receipt&&receipt.peer===e.peer){
      const plan=receipt.plan&&JSON.parse(receipt.plan),current=plan?.render
      const currentReceipt=current&&current.version===receipt.version&&current.proof_sha256===receipt.proof_hash&&current.print_sha256===receipt.print_hash
      const approve=currentReceipt&&receipt.state==='AWAITING_APPROVAL'&&e.type==='text'&&!e.needsReview&&!e.mediaId&&exactApproval(e.text)
      if(approve){
        run('UPDATE proof_receipts SET approval_event=? WHERE tenant=? AND phone=? AND message=?',e.id,tenant,phoneId,e.replyTo)
        run('UPDATE batches SET state=?,reason=?,updated=? WHERE id=?','READY','اعتماد مطابق للبروفة الحالية',now,receipt.batch)
      }else if(currentReceipt&&['AWAITING_APPROVAL','READY'].includes(receipt.state)&&!(receipt.state==='READY'&&e.type==='text'&&exactApproval(e.text)&&!e.mediaId&&!e.needsReview)){
        run('UPDATE batches SET state=?,reason=?,updated=?,claim=NULL WHERE id=?','HOLD','رد يحتاج مراجعة أو تعديل؛ الاعتماد موقوف',now,receipt.batch)
      }
      const ordinal=one('SELECT COUNT(*) AS n FROM incoming WHERE batch=?',receipt.batch).n
      run('INSERT INTO incoming VALUES(?,?,?,?,?,?)',tenant,phoneId,e.id,receipt.batch,ordinal,JSON.stringify(e))
      results.push({id:e.id,batch:receipt.batch,duplicate:false});continue
    }
    // A message referring to an existing proof or arriving during preparation
    // needs an explicit item/revision association before another design can start.
    // Do not reroute based only on peer or create a fresh order from an approval.
    if(!active||!['COLLECTING','PROCESSING','DESIGNING','HOLD','WAIT_DETAILS','DESIGN_PENDING','REVIEW','AWAITING_APPROVAL','READY'].includes(active.state)){
      const id=randomUUID()
      const hold=!!e.replyTo||/^(?:اعتمد|اعتمدت|موافق|تمام|اطبع|إلغاء|الغاء)(?:\s|$)/.test(e.text||'')
      run('INSERT INTO batches VALUES(?,?,?,?,?,?,?,?,?,?)',id,tenant,phoneId,e.peer,hold?'HOLD':'COLLECTING',now,now,null,hold?'رد يحتاج ربط ببروفة محددة':null,null)
      active=one('SELECT * FROM batches WHERE id=?',id)
    }else if(active.state==='PROCESSING'||active.state==='DESIGNING'||active.state==='REVIEW'||active.state==='DESIGN_PENDING'||active.state==='AWAITING_APPROVAL'||active.state==='READY'){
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
   const nextVersion=(one('SELECT version FROM design_versions WHERE batch=?',row.id)?.version||0)+1
   run('INSERT INTO design_versions VALUES(?,?) ON CONFLICT(batch) DO UPDATE SET version=excluded.version',row.id,nextVersion)
   return {id:row.id,tenant,phoneId,peer:row.peer,claim:token,events,plan:JSON.parse(row.plan),stage:'DESIGNING',nextVersion}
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
 // Receipt registration is local only; a future trusted delivery adapter must
 // supply actual provider delivery acknowledgement, not a generated guess.
 function recordProofSent(id,receipt){
  if(!receipt||receipt.verifiedTransport!==true||!/^wamid\.[A-Za-z0-9+/=_:-]+$/.test(receipt.messageId||'')||receipt.messageId.length>512)return false
  return transaction(()=>{
   const row=one('SELECT * FROM batches WHERE id=? AND tenant=? AND phone=?',id,tenant,phoneId)
   const m=row?.plan&&JSON.parse(row.plan).render
   if(row?.state!=='REVIEW'||row.peer!==receipt.peer||!m||m.tenant!==tenant||m.item!==id||m.state!=='REVIEW'||m.approval!==null||m.version!==receipt.version||!validHash(m.proof_sha256)||!validHash(m.print_sha256)||m.proof_sha256!==receipt.proofHash||one('SELECT version FROM design_versions WHERE batch=?',id)?.version!==m.version)return false
   if(one('SELECT 1 FROM proof_receipts WHERE tenant=? AND phone=? AND message=?',tenant,phoneId,receipt.messageId))return false
   run('INSERT INTO proof_receipts VALUES(?,?,?,?,?,?,?,NULL)',tenant,phoneId,receipt.messageId,id,m.version,m.proof_sha256,m.print_sha256)
   run('UPDATE batches SET state=?,reason=?,updated=? WHERE id=?','AWAITING_APPROVAL','بانتظار اعتماد العميل لنفس البروفة',clock(),id)
   return true
  })
 }
 // Pull-only, offline candidate. No machine adapter, no persistent Ready copy.
 // A subsequent message revokes readiness; downstream must revalidate before
 // any eventual execution. File identity is checked from bytes, never filename.
 function getPrintCandidate(id,reviewRoot){
  if(!path.isAbsolute(reviewRoot))throw Error('explicit review root required')
  return transaction(()=>{
   const row=one('SELECT * FROM batches WHERE id=? AND tenant=? AND phone=?',id,tenant,phoneId)
   if(row?.state!=='READY')return null
   const plan=JSON.parse(row.plan),m=plan.render
   const r=one('SELECT * FROM proof_receipts WHERE batch=? AND version=? AND tenant=? AND phone=?',id,m.version,tenant,phoneId)
   if(!r?.approval_event||r.print_hash!==m.print_sha256||r.proof_hash!==m.proof_sha256)return null
   let bytes
   try{
    const base=fs.realpathSync(reviewRoot),expected=path.join(base,'Review',tenant,id,'v'+m.version,'print.png')
    if(fs.realpathSync(expected)!==expected)throw Error('unexpected path')
    bytes=fs.readFileSync(expected)
    if(hash(bytes)!==r.print_hash)throw Error('hash mismatch')
   }catch{
    run('UPDATE batches SET state=?,reason=?,updated=? WHERE id=?','HOLD','ملف الطباعة غير مطابق؛ الاعتماد موقوف',clock(),id)
    return null
   }
   return {orderId:id,tenant,version:m.version,product:plan.product,sizeCm:m.size_cm,dpi:m.dpi,printSha256:r.print_hash,proofSha256:r.proof_hash,approvalEvent:r.approval_event,mode:'OFFLINE_ONLY',bytes}
  })
 }
 const list=()=>all('SELECT id,peer,state,reason,plan,created,updated FROM batches WHERE tenant=? AND phone=? ORDER BY created,rowid',tenant,phoneId)
 const close=()=>db.close()
 return {ingest,ingestWebhook,claimNext,claimDesignNext,complete,processNext,processDesignNext,recoverInterrupted,requeueReviewed,closeReviewed,recordProofSent,getPrintCandidate,list,close}
}
module.exports={openQueue}
