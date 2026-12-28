async function runTests(createReader,loadExistingModule){
const assert=(x,m)=>{if(!x)throw Error(m)};
const names=['بنود الأوردرات','العملاء','عملاء منع التسليم بالمديونية'];
const fresh=()=>names.map(sheetName=>({sheetName,status:'ready',rowCount:1,sourceLastRow:1,syncedAt:new Date().toISOString()}));
function fixture(overrides={},behavior={}) {
 let calls=[];
 let count=0;
 const config={offlineFixtureOnly:true,loadExistingModule,attestedScope:{tenant:'SYN_TENANT',actor:'SYN_ACTOR',verified:true,source:'synthetic_scope_fixture',screens:['print']},employeeSession:{username:'SYNTHETIC_EMPLOYEE',token:'SYNTHETIC_SESSION_TOKEN'},transport:async(url,opts)=>{
   calls.push([url,opts.method]);assert(opts.redirect==='error','redirect guard');
   let response;
   if(opts.method==='POST')response={edgeToken:'SYNTHETIC_EDGE',expiresIn:600};
   else{
     count++;
     assert(opts.headers.authorization==='Bearer SYNTHETIC_EDGE','bearer');
     if(behavior.first401&&count===1)return {status:401,ok:false,text:async()=>JSON.stringify({success:false})};
     response={success:true,mirrors:fresh(),rows:[{orderId:'SYN_01',lineId:'LINE_01',status:'HOLD',name:'PRIVATE_DROP',phone:'PRIVATE_DROP',notes:'PRIVATE_DROP'}],...overrides};
   }
   return {status:200,ok:true,redirected:behavior.redirect===true,text:async()=>JSON.stringify(response)};
 }};
 return {config,calls};
}
let n=0;
const test=async(name,fn)=>{await fn();n++;console.log('PASS '+name)};
await test('real upstream session exchange + GET page, no mouse, redacted projection',async()=>{let f=fixture();let x=await createReader(f.config).readPage({screen:'print'});assert(x.status==='OFFLINE_FIXTURE_ONLY'&&x.verified===false&&x.rows.length===1&&!JSON.stringify(x).includes('PRIVATE_DROP')&&f.calls.length===2,'read')});
await test('401 re-exchange once',async()=>{let f=fixture({}, {first401:true});let x=await createReader(f.config).readPage({screen:'print'});assert(x.status==='OFFLINE_FIXTURE_ONLY'&&f.calls.length===4,'401')});
await test('missing mirror holds and never uses fallback',async()=>{let f=fixture({mirrors:[]});let x=await createReader(f.config).readPage({screen:'print'});assert(x.status==='HOLD'&&!x.rows.length&&f.calls.length===2,'missing')});
await test('stale mirror holds',async()=>{let mirrors=fresh();mirrors[1].syncedAt=new Date(Date.now()-360000).toISOString();let f=fixture({mirrors});let x=await createReader(f.config).readPage({screen:'print'});assert(x.status==='HOLD','stale')});
await test('parity mismatch holds',async()=>{let mirrors=fresh();mirrors[0].rowCount=2;let f=fixture({mirrors});let x=await createReader(f.config).readPage({screen:'print'});assert(x.status==='HOLD','parity')});
await test('duplicate line identity blocks entire page',async()=>{let row={orderId:'SYN_01',lineId:'LINE_01',status:'HOLD'};let f=fixture({rows:[row,row]});let x=await createReader(f.config).readPage({screen:'print'});assert(x.reason==='DUPLICATE_LINE_IDENTITY','duplicate')});
await test('explicit cross tenant blocks entire page',async()=>{let f=fixture({rows:[{tenant:'OTHER',orderId:'SYN_01',lineId:'LINE_01',status:'HOLD'}]});let x=await createReader(f.config).readPage({screen:'print'});assert(x.reason==='UNVERIFIED_LINE_IDENTITY','tenant')});
await test('missing line id blocks entire page',async()=>{let f=fixture({rows:[{orderId:'SYN_01',status:'HOLD'}]});let x=await createReader(f.config).readPage({screen:'print'});assert(x.reason==='UNVERIFIED_LINE_IDENTITY','line')});
await test('unauthorized screen never calls transport',async()=>{let f=fixture();try{await createReader(f.config).readPage({screen:'laser'});throw Error('not blocked')}catch(e){assert(e.code==='QUERY_DENIED'&&!f.calls.length,'scope')}});
await test('redirect denied, no data returned',async()=>{let f=fixture({}, {redirect:true});let x=await createReader(f.config).readPage({screen:'print'});assert(x.status==='HOLD'&&!x.rows.length&&f.calls.length===1,'redirect')});
await test('live execution and nonfixture credentials disabled',async()=>{let f=fixture();for(const cfg of [{...f.config,offlineFixtureOnly:false},{...f.config,employeeSession:{username:'REAL',token:'REAL'}}]){try{createReader(cfg);throw Error('not blocked')}catch(e){assert(['LIVE_DISABLED','SYNTHETIC_CREDENTIALS_ONLY'].includes(e.code),'fixture')}}assert(!f.calls.length,'network')});
await test('unexpected write endpoint blocked before transport',async()=>{let f=fixture();const original=f.config.loadExistingModule;let injected;
f.config.loadExistingModule=g=>{injected=g.fetch;original(g)};
createReader(f.config);
try{await injected('https://trendos-d1-api.trendmall-contact.workers.dev/v1/t12/orders/line-runtime/update',{method:'POST'});throw Error('not blocked')}catch(e){assert(e.code==='NETWORK_ROUTE_DENIED'&&!f.calls.length,'write')}});
console.log(n+' scenarios passed');
}
const fs=require('node:fs'),vm=require('node:vm'),{URLSearchParams}=require('node:url');
const source=fs.readFileSync(require('node:path').join(__dirname,'../../../trendos-edge-orders-read-v1.js'),'utf8');
const {createReader}=require('./background_read_fixture.cjs');
runTests(createReader,globals=>vm.runInNewContext(source,{...globals,URLSearchParams},{timeout:1000})).catch(error=>{console.error(error);process.exitCode=1});
