'use strict';
// BG-01 offline guard for the EXISTING TrendOS Edge Orders read module.
// No built-in network, secrets, production data, status writes, printing, polling daemon.
// A caller must supply a trusted isolated-module loader and synthetic transport for tests.
// Production remains NO_GO until authentication/scope and actual authority are verified.
const HOST='https://trendos-d1-api.trendmall-contact.workers.dev';
const SESSION='/v1/edge/orders/session', PAGE='/v1/edge/orders/02cr/page';
const screens=new Set(['print','laser','press','service']);
const id=x=>typeof x==='string'&&x.length>0&&x.length<=125&&/^[A-Za-z0-9_.:-]+$/.test(x);
const safeError=code=>Object.assign(Error(code),{code});
function createReader({loadExistingModule,transport,attestedScope,employeeSession,offlineFixtureOnly}) {
 if(offlineFixtureOnly!==true)throw safeError('LIVE_DISABLED');
 if(!attestedScope||attestedScope.verified!==true||attestedScope.source!=='synthetic_scope_fixture'||!id(attestedScope.tenant)||!id(attestedScope.actor)||!Array.isArray(attestedScope.screens)||!attestedScope.screens.every(x=>screens.has(x)))throw safeError('SCOPE_REQUIRED');
 if(!employeeSession||employeeSession.username!=='SYNTHETIC_EMPLOYEE'||employeeSession.token!=='SYNTHETIC_SESSION_TOKEN')throw safeError('SYNTHETIC_CREDENTIALS_ONLY');
 if(typeof transport!=='function'||typeof loadExistingModule!=='function')throw safeError('INJECTED_FIXTURE_REQUIRED');
 const scope={tenant:attestedScope.tenant,actor:attestedScope.actor,screens:[...attestedScope.screens]};
 const secret={...employeeSession};
 let reads=0;
 const window={MATBAGY_EDGE_ORDERS_READ_V1_ENABLED:true,MATBAGY_EDGE_ORDERS_CANARY_ONLY:false,MATBAGY_EDGE_ORDERS_ALLOWED_SCREENS:scope.screens,MATBAGY_EDGE_ORDERS_API_URL:HOST,MATBAGY_EDGE_ORDERS_MAX_MIRROR_AGE_MS:300000,state:{user:secret}};
 // Fail CLOSED where browser normally falls back to Apps Script. No legacy fallback I/O.
 window.trendosSecureApiV1922=async()=>{throw safeError('EDGE_NOT_QUALIFIED_NO_FALLBACK')};
 const kv=new Map();
 const sessionStorage={getItem:k=>kv.get(k)||null,setItem:(k,v)=>kv.set(k,String(v)),removeItem:k=>kv.delete(k)};
 const guardedFetch=async(url,opts={})=>{
   const u=String(url);
   if(u===HOST+SESSION&&opts.method==='POST') {
     let p;try{p=JSON.parse(opts.body)}catch(_){throw safeError('BAD_SESSION_REQUEST')}
     if(p.username!==secret.username||p.token!==secret.token||Object.keys(p).sort().join(',')!=='token,username')throw safeError('BAD_SESSION_REQUEST');
   } else if(u.startsWith(HOST+PAGE+'?')&&opts.method==='GET'&&opts.body===undefined&&typeof opts.headers?.authorization==='string'&&opts.headers.authorization.startsWith('Bearer ')) {
     const q=Object.fromEntries(u.slice((HOST+PAGE+'?').length).split('&').map(x=>x.split('=').map(decodeURIComponent)));
     if(Object.keys(q).sort().join(',')!=='page,pageSize,screen'||!scope.screens.includes(q.screen)||!/^\d+$/.test(q.page)||!/^\d+$/.test(q.pageSize)||Number(q.page)<1||Number(q.page)>1000||Number(q.pageSize)<1||Number(q.pageSize)>100)throw safeError('QUERY_DENIED');
     if(++reads>100)throw safeError('FIXTURE_READ_LIMIT');
   } else throw safeError('NETWORK_ROUTE_DENIED');
   // No secret or URL is logged. Synthetic transport must honor redirect:error.
   const result=await transport(u,{...opts,redirect:'error'});
   if(!result||result.redirected===true)throw safeError('REDIRECT_DENIED');
   return result;
 };
 loadExistingModule({window,sessionStorage,fetch:guardedFetch,console:{warn(){}}});
 if(window.trendosSecureApiV1922.__trendosEdgeOrdersReadV1!==true)throw safeError('EXISTING_MODULE_NOT_INSTALLED');
 const readPage=async({screen,page=1,pageSize=50}={})=>{
   if(!scope.screens.includes(screen)||!Number.isSafeInteger(page)||page<1||page>1000||!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>100)throw safeError('QUERY_DENIED');
   let r;
   try{r=await window.trendosSecureApiV1922('getRowsPageV1931',{screen,page,pageSize})}catch(_){return {status:'HOLD',reason:'EDGE_NOT_QUALIFIED_NO_FALLBACK',rows:[]}}
   if(!r||!Array.isArray(r.rows)||r.rows.length>pageSize)return {status:'HOLD',reason:'INVALID_PAGE',rows:[]};
   const keys=new Set(), rows=[];
   for(const x of r.rows){
     if(!x||!id(x.orderId)||!id(x.lineId)||typeof x.status!=='string'||x.status.length>100||x.tenant!==undefined&&x.tenant!==scope.tenant)return {status:'HOLD',reason:'UNVERIFIED_LINE_IDENTITY',rows:[]};
     const key=x.orderId+'|'+x.lineId;
     if(keys.has(key))return {status:'HOLD',reason:'DUPLICATE_LINE_IDENTITY',rows:[]};
     keys.add(key);rows.push({orderId:x.orderId,lineId:x.lineId,status:x.status,screen,cloudNative:x.cloudNative===true});
   }
   // Deliberately NOT a verified input to Bashkateb: proof of production tenant/actor and row/asset version comes later.
   return {status:'OFFLINE_FIXTURE_ONLY',tenant:scope.tenant,actor:scope.actor,screen,page,rows,verified:false,dispatchAuthorized:false,writeAuthorized:false,printAuthorized:false};
 };
 return Object.freeze({readPage});
}
module.exports={createReader,HOST,SESSION,PAGE};