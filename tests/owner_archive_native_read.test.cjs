const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const src=fs.readFileSync('trend-master-resilience-v1931.js','utf8');
const a=src.indexOf('  function requestPanel(panel,params)'),b=src.indexOf('  function readPanel(',a);
const block=src.slice(a,b);
function fixture({role='admin',mode='GENERAL',native=true,reply}={}){
 const requests=[];
 const window={MATBAGY_EMPLOYEE_CORE_CUTOVER_MODE:mode,MATBAGY_EMPLOYEE_NATIVE_AUTH_V1:native,state:{user:{role}},trendosEmployeeApiV1:async(action,params)=>{requests.push({action,params});return reply||{success:true,version:'ENTRY614_D1_EMPLOYEE_CORE_V1',archive:{success:true,rows:[{orderId:'SYNTH-1'}],pagination:{page:3,totalPages:4,totalRows:31}},permissions:{canManageArchive:true},debtControl:{secret:'unused'}}}};
 const read=new Function('window','txt','cleanContext','LEGACY_ACTION','PANEL_ACTION',block+'\nreturn requestPanel;')(window,v=>String(v??''),p=>({...p,archivePage:p.archivePage||1}),'getTrendMasterCenterV1931','getTrendMasterPanelV1931');
 return {read,requests};
}
test('archive uses canonical Native Core, exact page and permission only',async()=>{
 const {read,requests}=fixture();const result=await read('archive',{archivePage:3,archiveQuery:'SYNTH'});
 assert.equal(requests.length,1);assert.equal(requests[0].action,'getTrendMasterCenterV1931');
 assert.equal(requests[0].params.archivePage,3);assert.equal(result.archive.pagination.totalRows,31);
 assert.equal(result.nativeArchiveReadOnly,true);assert.equal(result.debtControl,undefined);
});
test('unauthorized/local role or unavailable native mode cannot trigger legacy archive',async()=>{
 for(const role of ['print','laser','']){const {read,requests}=fixture({role});const r=await read('archive',{});assert.equal(r.permissions.canManageArchive,false);assert.equal(requests.length,0);}
 for(const args of [{mode:'OFF'},{native:false}]){const {read,requests}=fixture(args);await assert.rejects(read('archive',{}));assert.equal(requests.length,0);}
});
test('wrong response version and permission denied fail closed',async()=>{
 const wrong=fixture({reply:{success:true,version:'legacy',archive:{success:true}}});
 await assert.rejects(wrong.read('archive',{}));assert.equal(wrong.requests.length,1);
 const denied=fixture({reply:{success:true,version:'ENTRY614_D1_EMPLOYEE_CORE_V1',archive:{success:true,rows:[{orderId:'FORBIDDEN'}]},permissions:{canManageArchive:false}}});
 const r=await denied.read('archive',{});assert.equal(r.permissions.canManageArchive,false);assert.equal(r.archive.rows.length,0);
});
test('other panels unchanged; stale archive result rejected, restore not advertised for read-only Native result',async()=>{
 const {read,requests}=fixture();await read('summary',{});assert.equal(requests[0].action,'getTrendMasterPanelV1931');
 assert.ok(src.includes("outcome.key!==latestArchiveKey"));assert.ok(src.includes("d.nativeArchiveReadOnly?'':'<button"));
 new Function(src);
});