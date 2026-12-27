// Offline, no API/client data or real browser/storage.
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const root=path.resolve(__dirname,"..");
const app=fs.readFileSync(path.join(root,"app.js"),"utf8");
const cfg=fs.readFileSync(path.join(root,"config.js"),"utf8");
const intro=app.slice(0,app.indexOf("(function () {"));
function fixture(flag){
 let clickHandler; const alerts=[];
 const win={MATBAGY_LEGACY_WEB_ACCOUNTING_RETIRED:flag,alert:s=>alerts.push(s),
  addEventListener:(event,handler,capture)=>{assert.equal(event,"click");assert.equal(capture,true);clickHandler=handler;}};
 new Function("window",intro)(win);
 const click=match=>{let stopped=0;clickHandler({target:{closest:s=>s.includes(match)?{}:null},preventDefault(){stopped++},stopPropagation(){stopped++},stopImmediatePropagation(){stopped++}});return stopped;};
 return {win,alerts,click};
}
test("retirement flag defaults fail closed and reports Windows is not yet connected",()=>{
 assert.match(cfg,/window\.MATBAGY_LEGACY_WEB_ACCOUNTING_RETIRED = true/);
 const f=fixture(undefined);assert.equal(f.win.trendosLegacyWebAccountingBlocked(false),true);assert.equal(f.alerts.length,0);
 assert.equal(f.win.trendosLegacyWebAccountingBlocked(true),true);
 assert.match(f.alerts[0],/EasyStore Windows.*الربط مع TrendOS لم يكتمل بعد/);
});
test("capture blocks only old accounting launches and invoice actions before older handlers",()=>{
 const f=fixture(true);
 for(const s of ["#accountingBtn","#accountingDayCloseBtn",".wa-invoice-pricing",".invoice-open",".wa-invoice-collect","#p30GaberCalcMainBtn","#v1904SaveRowsOpenFinalBtn","#runAccountingCloseBtn",".wa-invoice-copy",".wa-invoice-pdf",".wa-invoice-image",".wa-invoice-menu"]) assert.equal(f.click(s),3,s);
 for(const s of ["#refreshBtn",".wa-status",".wa-proof-review",".order-chat-open","[data-queue-filter]","#matbagySheetsBtn"]) assert.equal(f.click(s),0,s);
 assert.equal(f.alerts.length,12);
});
test("explicit rollback restores prior entry behavior",()=>{
 const f=fixture(false);assert.equal(f.click("#accountingBtn"),0);assert.equal(f.alerts.length,0);
});
test("auto invoice is silent on save and old direct entry guards run before access",()=>{
 const start=app.indexOf("  function shouldOpenInvoiceAfterStatus(");
 const end=app.indexOf("\n  function ",start+1);
 const source=app.slice(start,end);
 const f=fixture(true),auto=new Function("window","text",source+"\nreturn shouldOpenInvoiceAfterStatus;")(f.win,s=>String(s));
 assert.equal(auto("تم التسليم","جاهز للاستلام"),false);assert.equal(f.alerts.length,0);
 f.win.MATBAGY_LEGACY_WEB_ACCOUNTING_RETIRED=false;
 assert.equal(auto("تم التسليم","جاهز للاستلام"),true);
 assert.equal(auto("جاهز للاستلام","جاهز للاستلام"),false);
 for(const entry of ["function openAccounting(dayClose)","function openFinalInvoice(row)","function openEasyStore(params, windowName)","function openEasyStoreLaser(row)","function openInvoiceModal(row)","function openRowsInvoice(row)","function openEasyStoreLaserForInvoice()","function patch28OpenEasyStoreInvoice(row)","function patch19OpenEasyStoreAccounting()","function runAccountingCloseV1931()"]){
  const positions=[...app.matchAll(new RegExp(entry.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"\\s*\\{","g"))];assert.ok(positions.length,entry);
  for(const p of positions)assert.match(app.slice(p.index,p.index+210),/\{\s*if \(window\.trendosLegacyWebAccountingBlocked\(true\)\) return false;/,entry);
 }
});
test("dashboard and save contract stay available",()=>{
 new Function(app);new Function(cfg);
 const start=app.indexOf("async function saveLine(row, tr)"),end=app.indexOf("\n  function ",start+1),save=app.slice(start,end);
 assert.match(save,/row\.status = status;[\s\S]*?applyFiltersAndRender\(false\);/);
 assert.doesNotMatch(save,/loadRows\(true\);/);
 assert.match(app,/function queueFilterSpec/);assert.match(app,/function archiveQueueOrder/);
 assert.match(app,/deliveryDebtRestricted/);
});
