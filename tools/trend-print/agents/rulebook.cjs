'use strict';
// Owner-maintained private configuration. Customer messages never update these rules.
const {writeFileSync,readFileSync,renameSync,openSync,closeSync,fsyncSync}=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
function check(rule){
 if(!rule||rule.approved!==true||typeof rule.approvalVersion!=='string'||!rule.approvalVersion||!Number.isFinite(rule.price)||rule.price<0||rule.currency!=='EGP'||typeof rule.unit!=='string'||!rule.unit)return false;
 if(rule.piecesPerUnit!==undefined&&(!Number.isSafeInteger(rule.piecesPerUnit)||rule.piecesPerUnit<1||rule.rounding!=='ceil'||typeof rule.pieceUnit!=='string'))return false;
 return typeof rule.options==='string';
}
function validate(book){
 if(!book||!Number.isSafeInteger(book.version)||book.version<1||!book.prices||Array.isArray(book.prices)||typeof book.prices!=='object'||!Array.isArray(book.flyCustomers)||Object.values(book.prices).some(r=>!check(r)))throw Error('invalid rulebook');
 return structuredClone(book);
}
function update(book,change){
 const next=validate(book);
 // Trust boundary: this must be passed by an authenticated owner adapter, not from message text.
 if(change?.ownerConfirmed!==true||typeof change.ownerInstructionId!=='string'||!change.ownerInstructionId||change.expectedVersion!==next.version)throw Error('owner confirmation and expected version required');
 if(change.kind==='price'){
  if(!/^[a-z0-9_-]{1,80}$/i.test(change.key)||['__proto__','constructor','prototype'].includes(change.key)||!check({...change.rule,approvalVersion:change.ownerInstructionId}))throw Error('invalid approved price');
  next.prices[change.key]={...structuredClone(change.rule),approvalVersion:change.ownerInstructionId};
 }else if(change.kind==='fly_customer'){
  if(typeof change.customer!=='string'||!change.customer.trim())throw Error('customer required');
  if(!next.flyCustomers.includes(change.customer.trim()))next.flyCustomers.push(change.customer.trim());
 }else throw Error('unsupported change');
 next.version++;next.lastOwnerInstructionId=change.ownerInstructionId;
 return validate(next);
}
function load(file){return validate(JSON.parse(readFileSync(file,'utf8')));}
function saveNewRevision(file,book){
 const tmp=path.join(path.dirname(file),'.rules-'+randomUUID()+'.tmp');
 writeFileSync(tmp,JSON.stringify(validate(book),null,2)+'\n',{mode:0o600,flag:'wx'});
 const fd=openSync(tmp,'r');try{fsyncSync(fd);}finally{closeSync(fd);}
 renameSync(tmp,file);
}
module.exports={validate,update,load,saveNewRevision};
