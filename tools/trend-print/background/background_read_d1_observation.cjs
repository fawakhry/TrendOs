'use strict';
const {createHash}=require('node:crypto');
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_.:-]{1,125}$/.test(x);
const LIVE_DISABLED='BG02_LIVE_DISABLED';
const FIXTURE_TOKEN='SYNTHETIC_D1_READ_TOKEN';
// Same observed T12 production schema; this is intentionally limited to new print lines,
// NOT an assertion that raw D1 alone represents the merged/fresh TrendOS authority.
const SQL=`WITH scoped AS (SELECT l.order_id AS order_id,l.line_id AS line_id,l.qty,l.priority,COALESCE(r.status,l.status) AS status,l.heat_press,l.fly_print,COALESCE(r.updated_at,l.updated_at) AS revision FROM t12_prod_lines l JOIN t12_prod_orders o ON o.order_id=l.order_id LEFT JOIN t12_prod_line_runtime r ON r.line_id=l.line_id WHERE instr(l.department,'طباعة')>0 AND COALESCE(r.status,l.status)='طلب جديد' AND NOT EXISTS(SELECT 1 FROM employee_core_archive_lines_v1 a WHERE a.line_id=l.line_id) ORDER BY l.order_id,l.line_id LIMIT 101) SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now') AS server_time,(SELECT COUNT(*) FROM scoped) AS result_count,COALESCE((SELECT json_group_array(json_object('order_id',order_id,'line_id',line_id,'qty',qty,'priority',priority,'status',status,'heat_press',heat_press,'fly_print',fly_print,'revision',revision)) FROM scoped),'[]') AS rows_json;`;
const schemaKeys=['order_id','line_id','qty','priority','status','heat_press','fly_print','revision'].sort().join('|');
function validatedScope(s) {
 if(!s||s.fixtureOnly!==true||s.scopeSource!=='synthetic_scope_fixture'||s.verified!==true||s.permission!=='D1_READ_ONLY'||s.screen!=='print'||!id(s.tenant)||!id(s.workerIdentity)||!/^[a-f0-9]{32}$/.test(s.accountId||'')||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s.databaseId||''))
   throw Error('SCOPE_OR_PERMISSION_UNQUALIFIED');
 return {tenant:s.tenant,workerIdentity:s.workerIdentity,accountId:s.accountId,databaseId:s.databaseId,screen:'print',permission:'D1_READ_ONLY',fixtureOnly:true};
}
function validateRaw(body,nowMs) {
 if(!body||body.success!==true||!Array.isArray(body.result)||body.result.length!==1)throw Error('INVALID_D1_RESULT');
 const r=body.result[0];
 if(r.success!==true||!r.meta||r.meta.changed_db!==false||r.meta.changes!==0||!Array.isArray(r.results)||r.results.length!==1)throw Error('READ_ONLY_RECEIPT_REQUIRED');
 const x=r.results[0], at=Date.parse(x.server_time);
 if(!Number.isFinite(nowMs)||!Number.isFinite(at)||Math.abs(nowMs-at)>120000)throw Error('STALE_OR_CLOCK_SKEW');
 let rows;try{rows=JSON.parse(x.rows_json)}catch(_){throw Error('INVALID_ROWS_JSON')}
 if(!Array.isArray(rows)||!Number.isSafeInteger(x.result_count)||x.result_count!==rows.length||rows.length>100)throw Error('INCOMPLETE_OR_OVERSIZE_SNAPSHOT');
 const keys=new Set(), safe=[];
 for(const y of rows) {
  if(!y||Object.keys(y).sort().join('|')!==schemaKeys||!id(y.order_id)||!id(y.line_id)||!Number.isSafeInteger(y.qty)||y.qty<1||!['عادي','عاجل'].includes(y.priority)||y.status!=='طلب جديد'||![0,1].includes(y.heat_press)||![0,1].includes(y.fly_print)||typeof y.revision!=='string'||!y.revision||y.revision.length>64)throw Error('INVALID_OR_UNSCOPED_ORDER_LINE');
  const key=y.order_id+'|'+y.line_id;
  if(keys.has(key))throw Error('DUPLICATE_LINE');
  keys.add(key);safe.push({orderId:y.order_id,lineId:y.line_id,qty:y.qty,priority:y.priority,status:y.status,heatPress:y.heat_press,flyPrint:y.fly_print,revision:y.revision});
 }
 safe.sort((a,b)=>(a.orderId+'|'+a.lineId).localeCompare(b.orderId+'|'+b.lineId));
 return {observedAt:at,rows:safe,snapshotHash:digest(safe)};
}
function createOfflineReader({scope,credentialProvider,transport,clock=Date.now,offlineFixtureOnly}) {
 if(offlineFixtureOnly!==true)throw Error(LIVE_DISABLED);
 const s=validatedScope(scope);
 if(typeof credentialProvider!=='function'||typeof transport!=='function')throw Error('INJECTED_FIXTURE_REQUIRED');
 return {async read(){
  let credential;
  try{credential=await credentialProvider({target:'TrendOS/Bashkateb/D1Read',workerIdentity:s.workerIdentity})}catch(_){throw Error('CREDENTIAL_UNAVAILABLE')}
  // This prototype rejects real tokens by construction. A future approved adapter
  // must use CredReadW under the exact provisioned service user, and never log bytes.
  if(!credential||credential.fixtureOnly!==true||credential.kind!=='WINDOWS_CREDENTIAL_MANAGER'||credential.workerIdentity!==s.workerIdentity||credential.token!==FIXTURE_TOKEN)throw Error('FIXTURE_CREDENTIAL_REQUIRED');
  const url='https://api.cloudflare.com/client/v4/accounts/'+s.accountId+'/d1/database/'+s.databaseId+'/query';
  let body;
  try {
   const res=await transport(url,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+FIXTURE_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({sql:SQL})});
   if(!res||res.redirected===true||res.status!==200||typeof res.json!=='function')throw Error('REQUEST_DENIED');
   body=await res.json();
  }catch(_){throw Error('D1_READ_FAILED_NO_FALLBACK')}
  const receipt=validateRaw(body,clock());
  return {mode:'OFFLINE_FIXTURE_ONLY',scope:s,verified:false,dispatchAuthorized:false,writeAuthorized:false,printAuthorized:false,...receipt};
 }};
}
// This ledger stores only keyed hashes/IDs and observation events, not credentials,
// names or artwork. Actual dispatch remains Bashkateb's separate claim ledger.
function openObservationLedger(db,scope) {
 const s=validatedScope(scope), scopeKey=digest(s);
 db.exec(`CREATE TABLE IF NOT EXISTS bg02_cursor(scope_key TEXT PRIMARY KEY,at INTEGER NOT NULL,snapshot TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS bg02_seen(scope_key TEXT NOT NULL,line_key TEXT NOT NULL,hash TEXT NOT NULL,present INTEGER NOT NULL,PRIMARY KEY(scope_key,line_key));
 CREATE TABLE IF NOT EXISTS bg02_events(scope_key TEXT NOT NULL,event_key TEXT NOT NULL,line_key TEXT NOT NULL,kind TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(scope_key,event_key));`);
 const cur=db.prepare('SELECT at,snapshot FROM bg02_cursor WHERE scope_key=?');
 const seen=db.prepare('SELECT line_key,hash,present FROM bg02_seen WHERE scope_key=?');
 const up=db.prepare('INSERT INTO bg02_seen VALUES(?,?,?,?) ON CONFLICT(scope_key,line_key) DO UPDATE SET hash=excluded.hash,present=excluded.present');
 const event=db.prepare('INSERT OR IGNORE INTO bg02_events VALUES(?,?,?,?,?)');
 const commit=db.prepare('INSERT INTO bg02_cursor VALUES(?,?,?) ON CONFLICT(scope_key) DO UPDATE SET at=excluded.at,snapshot=excluded.snapshot');
 return {accept(receipt){
   if(!receipt||receipt.mode!=='OFFLINE_FIXTURE_ONLY'||receipt.verified!==false||receipt.dispatchAuthorized!==false||receipt.writeAuthorized!==false||receipt.printAuthorized!==false||digest(receipt.scope)!==scopeKey||!Number.isSafeInteger(receipt.observedAt)||!Array.isArray(receipt.rows)||receipt.rows.length>100||digest(receipt.rows)!==receipt.snapshotHash)throw Error('INVALID_FIXTURE_RECEIPT');
   const map=new Map();
   for(const row of receipt.rows){
    if(!row||Object.keys(row).sort().join('|')!==['orderId','lineId','qty','priority','status','heatPress','flyPrint','revision'].sort().join('|')||!id(row.orderId)||!id(row.lineId)||!Number.isSafeInteger(row.qty)||row.qty<1||!['عادي','عاجل'].includes(row.priority)||row.status!=='طلب جديد'||![0,1].includes(row.heatPress)||![0,1].includes(row.flyPrint)||typeof row.revision!=='string'||!row.revision||row.revision.length>64||map.has(row.orderId+'|'+row.lineId))throw Error('DUPLICATE_OR_INVALID_LINE');
    map.set(row.orderId+'|'+row.lineId,digest(row));
   }
   db.exec('BEGIN IMMEDIATE');
   try{
    const old=cur.get(scopeKey);
    if(old&&receipt.observedAt<old.at)throw Error('STALE_CURSOR');
    if(old&&receipt.observedAt===old.at&&receipt.snapshotHash!==old.snapshot)throw Error('CONFLICTING_CURSOR');
    if(old&&receipt.observedAt===old.at&&receipt.snapshotHash===old.snapshot){db.exec('COMMIT');return {events:[],duplicate:true}}
    const prev=new Map(seen.all(scopeKey).map(r=>[r.line_key,r]));
    let out=[];
    const emit=(key,kind,hash)=>{
     const eventKey=digest([scopeKey,key,kind,hash,receipt.observedAt]);
     const z=event.run(scopeKey,eventKey,key,kind,receipt.observedAt);
     if(Number(z.changes)===1)out.push({eventKey,lineKey:key,kind,dispatchAuthorized:false});
    };
    for(const [k,h] of map){
     const prior=prev.get(k);
     if(!prior||prior.hash!==h||prior.present!==1)emit(k,prior?'CHANGED_OR_RETURNED':'OBSERVED',h);
     up.run(scopeKey,k,h,1);
    }
    for(const [k,prior] of prev)if(prior.present===1&&!map.has(k)){
     emit(k,'MISSING_NEEDS_RECONCILIATION',prior.hash);up.run(scopeKey,k,prior.hash,0);
    }
    commit.run(scopeKey,receipt.observedAt,receipt.snapshotHash);
    db.exec('COMMIT');return {events:out,duplicate:false};
   }catch(e){db.exec('ROLLBACK');throw e}
 }};
}
module.exports={SQL,createOfflineReader,openObservationLedger,validateRaw};