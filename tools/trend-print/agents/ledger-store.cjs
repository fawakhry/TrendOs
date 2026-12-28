'use strict';
// Durable per-tenant role receipt ledger; not WhatsApp or platform I/O.
const {DatabaseSync}=require('node:sqlite');
const {newLedger,record,proposeReaction}=require('./reactions.cjs');
const scope=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(s);
function openLedger(file,{tenant}={}){
 if(!scope(tenant)||typeof file!=='string'||!file)throw Error('tenant and database required');
 const db=new DatabaseSync(file);
 db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS role_ledgers(tenant TEXT NOT NULL,id TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(tenant,id));');
 const load=id=>{const x=db.prepare('SELECT body FROM role_ledgers WHERE tenant=? AND id=?').get(tenant,id);return x?JSON.parse(x.body):null};
 const transact=fn=>{db.exec('BEGIN IMMEDIATE');try{const out=fn();db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}};
 function init(config){
  return transact(()=>{const previous=load(config.orderId);if(previous)return previous;
   const state=newLedger(config);db.prepare('INSERT INTO role_ledgers VALUES(?,?,?)').run(tenant,state.orderId,JSON.stringify(state));return state;});
 }
 function apply(event){
  if(event?.tenant!==tenant)throw Error('tenant mismatch');
  return transact(()=>{const before=load(event.orderId);if(!before)throw Error('order ledger missing');
   const after=record(before,event);
   db.prepare('UPDATE role_ledgers SET body=? WHERE tenant=? AND id=?').run(JSON.stringify(after),tenant,event.orderId);
   return after;});
 }
 return {init,apply,load,propose(orderId,context){const state=load(orderId);return state?proposeReaction(state,context):null;},close(){db.close();}};
}
module.exports={openLedger};
