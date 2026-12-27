// Owner dashboard drill-down: offline synthetic tests; no network, no live writes.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname,"..");
const app = fs.readFileSync(path.join(root,"app.js"),"utf8");
const edge = fs.readFileSync(path.join(root,"cloudflare-d1/src/edge-orders-read-02cr-canary.mjs"),"utf8");
const html = fs.readFileSync(path.join(root,"index.html"),"utf8");
const dispatcher = fs.readFileSync(path.join(root,"employee-api-dispatcher-v1.js"),"utf8");
const functions = app.slice(app.indexOf("  function queueFilterSpec(kind)"),app.indexOf("  function renderDashboard(d)"));
const spec = new Function(functions+"\nreturn queueFilterSpec;")();
const edgeFn = edge.slice(edge.indexOf("function rowMatchesAppsFilters("),edge.indexOf("function statusCounts("));
const text = x=>String(x??"").trim();
const hidden=x=>["جاهز للاستلام","في قسم التسليمات","تم التسليم","ملغى","ملغي","تم التنفيذ","جاهز للطباعة","مكرر"].includes(x);
const matches = new Function("text","searchKey","isHeatPress","isHidden","isFlyPrint","isOperationalOverdue","parseDate","sameDay",edgeFn+"return rowMatchesAppsFilters;")(text,x=>text(x).toLowerCase(),x=>x==="نعم",hidden,x=>x==="نعم",()=>false,x=>new Date(x),(x,y)=>x?.toISOString().slice(0,10)===y?.toISOString().slice(0,10));
const rows=[{status:"طلب جديد",priority:"VIP",flyPrint:"نعم"},{status:"طلب جديد",priority:"عاجل"},{status:"طلب جديد",priority:""},{status:"جاهز للاستلام",priority:"عاجل"},{status:"تم التنفيذ"},{status:"في قسم التسليمات"},{status:"تم التسليم"},{status:"طلب جديد",priority:"عادي",heatPress:"نعم"}];
test("actual JS source parses; all explicit filters have real dropdown options",()=>{
 new Function(app);new Function(dispatcher);
 for(const kind of ["open","all","today","overdue","ready","deliveredToday","delivered","urgent","normal","debt","heat","fly","cancelled","stopped"]){
  assert.ok(spec(kind));for(const value of spec(kind)){if(value) assert.ok(html.includes('value="'+value+'"')||html.includes(">"+value+"</option>"),kind+" "+value);}
 }
 assert.equal(spec("__proto__"),null);
});
test("ready includes aliases across full list before paging; delivered is different; priority/press/fly are exact",()=>{
 for(const [kind,count] of [["ready",3],["delivered",1],["urgent",2],["normal",2],["fly",1],["heat",1],["all",8]]){
  const [statusFilter,priorityFilter,heatPressFilter]=spec(kind);
  assert.equal(rows.filter(row=>matches(row,{screen:"print",statusFilter,priorityFilter,heatPressFilter})).length,count,kind);
 }
 assert.equal(matches(rows[0],{screen:"laser",statusFilter:"__FLY_PRINT__"}),false);
 assert.ok(edge.indexOf("const filtered = enriched.filter") < edge.indexOf("rows:filtered.slice"));
});
test("drill-down clears stale filters and requests exactly one fresh page; busy does nothing",async()=>{
 const inits = {"statusFilter":"متوقف","priorityFilter":"عادي","heatPressFilter":"only","tableSearch":"old"};
 const options = Array.from(new Set(Object.values({ready:spec("ready"),urgent:spec("urgent"),all:spec("all")}).flat())).map(value=>({value}));
 const ctrls=Object.fromEntries(Object.entries(inits).map(([k,v])=>[k,{value:v,options}]));
 const state={user:{role:"admin"},screen:"print",currentPage:4,editing:false};
 let calls=0;const open=new Function("state","$","confirm","setLoading","loadRows","loadTrendMasterCenter","clearTimeout",functions+"\nreturn openQueueDashboardFilter;")(state,k=>ctrls[k],()=>true,()=>{},async()=>{calls++},async()=>{},()=>{});
 await open("ready");
 assert.equal(ctrls.statusFilter.value,"__READY_PICKUP__");assert.equal(ctrls.priorityFilter.value,"");assert.equal(ctrls.heatPressFilter.value,"");assert.equal(ctrls.tableSearch.value,"");assert.equal(state.currentPage,1);assert.equal(calls,1);
 state.saving=true;await open("delivered");assert.equal(calls,1);
});
test("archive action fail-closed on native route and validates server ACK",async()=>{
 assert.equal(dispatcher.split("CORE_CLOSE_ARCHIVE_NOT_READY").length,3);
 assert.ok(dispatcher.includes("'closeAndArchiveT12OrderV1'"));
 assert.ok(app.includes('result.archived !== true')&&app.includes('result.closed !== true')&&app.includes('result.cloudNative !== true'));
 const coreArchive = fs.readFileSync(path.join(root,"cloudflare-d1/src/t12-native-close-archive-v1.mjs"),"utf8");
 assert.ok(coreArchive.includes("native-close-archive-off")&&coreArchive.includes("native-order-not-all-delivered")&&coreArchive.includes("native-archive-db-guard-not-armed"));
 const block=app.slice(app.indexOf("  function queueCanArchiveOrder(row)"),app.indexOf("  function renderTable(rows)"));
 const state={user:{role:"admin"}},data=new Map(),requests=[];
 let reads=0,alerts=0,success=false;
 const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const archive=new Function("state","text","queueFilterBusy","confirm","setLoading","sessionStorage","api","authParams","loadRows","alert",block+"\nreturn {queueCanArchiveOrder,archiveQueueOrder};")(state,text,()=>false,()=>true,()=>{},storage,async(action,body)=>{requests.push({action,body});return success?{success:true,archived:true,closed:true,cloudNative:true,orderId:body.orderId}:{success:false,code:"native-order-not-all-delivered"};},v=>v,async()=>{reads++;},()=>{alerts++;});
 const row={orderId:"SYNTH-1",status:"تم التسليم"};
 assert.equal(archive.queueCanArchiveOrder({...row,status:"جاهز للاستلام"}),false);
 await archive.archiveQueueOrder(row,{});
 assert.equal(reads,0);assert.equal(alerts,1);assert.equal(requests[0].action,"closeAndArchiveT12OrderV1");
 success=true;await archive.archiveQueueOrder(row,{});
 assert.equal(requests[0].body.requestId,requests[1].body.requestId);assert.equal(reads,1);
 state.user.role="print";assert.equal(archive.queueCanArchiveOrder(row),false);
});
test("delivery guarded and read response freshness enforced; old click handlers skip new buttons",()=>{
 assert.ok(app.includes('row.deliveryDebtRestricted === true')&&app.includes('confirm("تأكيد تسليم البند'));
 assert.ok(app.includes('if (!stillCurrent()) return;'));
 assert.ok(app.includes("closest('[data-queue-filter]')"));
});

test("status save preserves instant legacy render; only active server drill-down schedules readback",()=>{
 const block=app.slice(app.indexOf("  function refreshQueueDrilldownAfterSave()"),app.indexOf("  function bindQueueDashboardCards(root)"));
 const state={screen:"print",serverPaging:{enabled:true},queueRowsSerial:1};let reads=0,local=0;
 const scheduled=[];
 const refresh=new Function("state","setTimeout","queueFilterBusy","loadRows","renderDashboard",block+"\nreturn refreshQueueDrilldownAfterSave;")(state,fn=>scheduled.push(fn),()=>false,()=>{reads++},()=>{local++});
 refresh();assert.equal(scheduled.length,0);
 state.queueDrilldownScreen="print";refresh();assert.equal(scheduled.length,1);scheduled.shift()();assert.equal(reads,1);
 refresh();state.queueRowsSerial++;scheduled.shift()();assert.equal(reads,1);
 state.serverPaging.enabled=false;state.dashboard={};refresh();assert.equal(local,1);
 const save=app.slice(app.indexOf("async function saveLine(row, tr)"),app.indexOf("\n  function ",app.indexOf("async function saveLine(row, tr)")+1));
 assert.doesNotMatch(save,/loadRows\(true\);/);
 assert.match(save,/refreshQueueDrilldownAfterSave\(\);/);
});
