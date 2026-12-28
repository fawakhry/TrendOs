'use strict';
// Local-only atomic handoff receipt ledger. No transport or execution adapter.
const path=require('node:path'),fs=require('node:fs'),{DatabaseSync}=require('node:sqlite');
const {validateHandoff,digest}=require('./bashkateb.cjs');
const ID=/^[A-Za-z0-9_-]{1,100}$/,TOKEN=/^[A-Za-z0-9_.:-]{1,220}$/;
const id=x=>typeof x==='string'&&ID.test(x),token=x=>typeof x==='string'&&TOKEN.test(x);
function openBashkatebLedger(file,{tenant,privateRoot,synthetic=false}={}){
 if(!id(tenant))throw Error('explicit tenant required');
 if(file===':memory:'){if(synthetic!==true)throw Error('memory is synthetic only');}
 else{
  if(!path.isAbsolute(file)||!path.isAbsolute(privateRoot||''))throw Error('absolute private ledger/root required');
  const root=fs.realpathSync(privateRoot),dir=fs.realpathSync(path.dirname(file)),resolved=path.join(dir,path.basename(file));
  if(root!==path.resolve(privateRoot)||!dir.startsWith(root+path.sep)&&dir!==root||!resolved.startsWith(root+path.sep)||!/^[-A-Za-z0-9_.]+\.sqlite$/.test(path.basename(resolved)))
   throw Error('ledger must be inside explicit private root');
  // Never intentionally accept source-tree/repository path as private evidence store.
  for(let p=root;;p=path.dirname(p)){if(fs.existsSync(path.join(p,'.git')))throw Error('private ledger cannot be inside git checkout');if(p===path.dirname(p))break;}
  if(fs.existsSync(resolved)&&(!fs.lstatSync(resolved).isFile()||fs.realpathSync(resolved)!==resolved))throw Error('unsafe ledger path');
  file=resolved;
 }
 const db=new DatabaseSync(file);
 db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS bashkateb_handoffs(tenant TEXT NOT NULL,order_id TEXT NOT NULL,version INTEGER NOT NULL,handoff_key TEXT NOT NULL,scope_hash TEXT NOT NULL,manifest_hash TEXT NOT NULL,facts_hash TEXT NOT NULL,target TEXT NOT NULL,state TEXT NOT NULL,claim_id TEXT NOT NULL,receipt_id TEXT,receipt_hash TEXT,PRIMARY KEY(tenant,order_id,version),UNIQUE(tenant,claim_id),UNIQUE(tenant,receipt_id));');
 const read=(orderId,version)=>db.prepare('SELECT * FROM bashkateb_handoffs WHERE tenant=? AND order_id=? AND version=?').get(tenant,orderId,version)||null;
 const txn=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 const safeRow=r=>r?{tenant:r.tenant,orderId:r.order_id,orderVersion:r.version,handoffKey:r.handoff_key,scopeHash:r.scope_hash,manifestHash:r.manifest_hash,factsHash:r.facts_hash,target:r.target,state:r.state,claimId:r.claim_id,receiptId:r.receipt_id}:null;
 function claim(plan,{claimId}={}){
  const h=plan?.handoff;
  if(plan?.status!=='ok'||plan.disposition!=='HANDOFF_PROPOSED'||!validateHandoff(h)||h.tenant!==tenant||!token(claimId)||
    !plan.privateManifest||digest(plan.privateManifest)!==h.manifestHash||
    !Array.isArray(plan.actions)||plan.actions.length!==1||plan.actions[0]?.type!=='bashkateb_handoff_proposal'||
    plan.actions[0]?.orderId!==h.orderId||digest(plan.actions[0]?.payload?.handoff??null)!==digest(h))
   throw Error('verified proposal and explicit claim id required');
  return txn(()=>{
   const old=read(h.orderId,h.orderVersion);
   if(old){
    if(old.handoff_key!==h.handoffKey)return {claimed:false,conflict:true,state:'HOLD'};
    return {claimed:false,duplicate:true,entry:safeRow(old)};
   }
   const prior=db.prepare('SELECT version FROM bashkateb_handoffs WHERE tenant=? AND order_id=? AND version<>?').get(tenant,h.orderId,h.orderVersion);
   if(prior)return {claimed:false,conflict:true,state:'HOLD',priorVersionReviewRequired:true};
   db.prepare('INSERT INTO bashkateb_handoffs VALUES(?,?,?,?,?,?,?,?,?,?,NULL,NULL)').run(tenant,h.orderId,h.orderVersion,h.handoffKey,h.scopeHash,h.manifestHash,h.factsHash,h.target,'CLAIMED',claimId);
   return {claimed:true,entry:safeRow(read(h.orderId,h.orderVersion))};
  });
 }
 // Acceptance is a transport-independent acknowledgement from a trusted
 // specialist adapter. It deliberately never means artwork completed/approved,
 // printed, delivered, paid, or messaged.
 function acceptReceipt(r){
  if(!r||r.tenant!==tenant||r.verified!==true||r.source!=='trusted_specialist_handoff_adapter'||r.kind!=='HANDOFF_ACCEPTED'||
    ['printed','delivered','paid','customerSent','platformWritten','machineOperated','approved'].some(k=>r[k]===true)||
    !id(r.orderId)||!Number.isSafeInteger(r.orderVersion)||r.orderVersion<1||!token(r.claimId)||!token(r.receiptId))throw Error('invalid handoff receipt');
  return txn(()=>{
   const old=read(r.orderId,r.orderVersion);
   if(!old||r.scopeHash!==old.scope_hash||r.handoffKey!==old.handoff_key||r.manifestHash!==old.manifest_hash||r.target!==old.target||r.claimId!==old.claim_id)throw Error('receipt binding mismatch');
   const rh=digest([r.tenant,r.orderId,r.orderVersion,r.handoffKey,r.scopeHash,r.manifestHash,r.target,r.claimId,r.receiptId,r.source,r.kind]);
   if(old.state==='ACCEPTED'){
    if(old.receipt_hash!==rh)throw Error('conflicting receipt');
    return {accepted:true,duplicate:true,entry:safeRow(old),handoffOnly:true};
   }
   if(old.state!=='CLAIMED')throw Error('unknown handoff state');
   db.prepare('UPDATE bashkateb_handoffs SET state=?,receipt_id=?,receipt_hash=? WHERE tenant=? AND order_id=? AND version=?').run('ACCEPTED',r.receiptId,rh,tenant,r.orderId,r.orderVersion);
   return {accepted:true,entry:safeRow(read(r.orderId,r.orderVersion)),handoffOnly:true};
  });
 }
 function load(orderId,orderVersion){if(!id(orderId)||!Number.isSafeInteger(orderVersion)||orderVersion<1)throw Error('invalid ledger key');return safeRow(read(orderId,orderVersion));}
 return {claim,acceptReceipt,load,close(){db.close();}};
}
module.exports={openBashkatebLedger};
