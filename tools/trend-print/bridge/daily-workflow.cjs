'use strict'
// User's actual daily shop layout. Test-only folder adapter; no machine output.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto')
const ROUTES=Object.freeze({
 photoPrint:['فوتو','طباعة'],photoBoard:['فوتو','تابلوهات'],photoLaminate:['فوتو','لامينيشن'],
 digitalSticker:['ديجيتال','استيكر'],digitalCouche:['ديجيتال','كوشيه'],digitalPrintCut:['ديجيتال','Print and Cut'],
 sublimationPrint:['سبلميشن','طباعة'],sublimationPress:['سبلميشن','مكبس'],dtf:['DTF']
})
const digest=b=>createHash('sha256').update(b).digest('hex')
const idOK=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(s)
function dayFolder(day){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||new Date(day+'T00:00:00Z').toISOString().slice(0,10)!==day)throw Error('invalid day')
 return day.slice(8,10)+'-'+day.slice(5,7)+'-'+day.slice(0,4)
}
function cairoDay(date=new Date()){
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date)
 const get=t=>parts.find(p=>p.type===t).value
 return get('year')+'-'+get('month')+'-'+get('day')
}
function mediaRules(route){
 if(!Object.hasOwn(ROUTES,route))throw Error('unconfirmed route')
 return ({digitalSticker:{sheetMm:[297,420]},digitalCouche:{sheetMm:[320,480]},dtf:{sheetMm:[600,1000]},digitalPrintCut:{roll:true,requiresCutPair:true,requiresCalibration:true}})[route]||{}
}
// All measures in integer mm. Nonrotating shelf arrangement; explicit margins
// and gap must be confirmed for real devices, not guessed by this planner.
function planSheets(items,{width,height,margin,gap}){
 if(!Array.isArray(items)||![width,height,margin,gap].every(Number.isSafeInteger)||Math.min(width,height)<=0||margin<0||gap<0||width<=2*margin||height<=2*margin)throw Error('invalid sheet settings')
 const pages=[],seen=new Set(),hold=[]
 let page=null,x=margin,y=margin,rowHeight=0
 for(const p of items){
  if(!p||!idOK(p.id)||seen.has(p.id)||![p.w,p.h].every(Number.isSafeInteger)||p.w<=0||p.h<=0)throw Error('invalid or duplicate placement')
  seen.add(p.id)
  if(p.w>width-2*margin||p.h>height-2*margin){hold.push(p.id);continue}
  if(!page||y+p.h>height-margin){page={placements:[],area:0};pages.push(page);x=margin;y=margin;rowHeight=0}
  if(x+p.w>width-margin){x=margin;y+=rowHeight+gap;rowHeight=0}
  if(y+p.h>height-margin){page={placements:[],area:0};pages.push(page);x=margin;y=margin;rowHeight=0}
  page.placements.push({id:p.id,x,y,w:p.w,h:p.h});page.area+=p.w*p.h
  x+=p.w+gap;rowHeight=Math.max(rowHeight,p.h)
 }
 return {width,height,margin,gap,pages:pages.map((p,i)=>({...p,part:i+1,utilization:p.area/(width*height)})),hold}
}
function planDtf(items,{margin,gap}){return planSheets(items,{width:600,height:1000,margin,gap})}
function exceptionSummary(orders,{now=Date.now(),dueSoonMs=3600000}={}){
 return orders.filter(o=>o.state!=='DONE'&&o.state!=='CLOSED'&&o.state!=='CANCELLED').flatMap(o=>{
  const reasons=[]
  if(o.state==='HOLD')reasons.push('REVIEW_REQUIRED')
  if(o.state==='WAIT_DETAILS'||o.state==='AWAITING_APPROVAL')reasons.push('WAITING_CUSTOMER')
  if(Number.isFinite(o.dueAt)&&o.dueAt<=now)reasons.push('OVERDUE')
  else if(Number.isFinite(o.dueAt)&&o.dueAt<=now+dueSoonMs)reasons.push('DUE_SOON')
  return reasons.length?[{orderId:o.orderId,reasons}]:[]
 })
}
function priorityQueue(orders,now=Date.now()){
 const priority=p=>p.priority==='fly'?0:p.priority==='urgent'?1:Number.isFinite(p.dueAt)&&p.dueAt<now?2:3
 return orders.filter(p=>p.state==='READY').slice().sort((a,b)=>priority(a)-priority(b)||(a.dueAt??Infinity)-(b.dueAt??Infinity)||a.orderId.localeCompare(b.orderId))
}
function openDailySandbox(root,{tenant,queue,reviewRoot}){
 if(!path.isAbsolute(root)||!idOK(tenant)||!queue||typeof queue.getPrintCandidate!=='function')throw Error('explicit sandbox and scoped queue required')
 if(!fs.existsSync(root))fs.mkdirSync(root,{recursive:true})
 const base=fs.realpathSync(root),marker=path.join(base,'.trend-daily-sandbox')
 if(!fs.existsSync(marker)){
  if(fs.readdirSync(base).length)throw Error('not an empty sandbox')
  fs.writeFileSync(marker,tenant,{flag:'wx'})
 }
 if(fs.readFileSync(marker,'utf8')!==tenant)throw Error('sandbox tenant mismatch')
 const folder=(day,route)=>{mediaRules(route);return path.join(base,dayFolder(day),...ROUTES[route])}
 function safeDir(p){if(!p.startsWith(base+path.sep))throw Error('path escape');let at=base;for(const s of path.relative(base,p).split(path.sep)){at=path.join(at,s);if(fs.existsSync(at)){if(!fs.lstatSync(at).isDirectory()||fs.realpathSync(at)!==at)throw Error('unsafe directory')}else fs.mkdirSync(at)}return p}
 function ensureDay(day){for(const route of Object.keys(ROUTES)){const f=safeDir(folder(day,route));safeDir(path.join(f,'XX'));safeDir(path.join(f,'Hold'))}return dayFolder(day)}
 function readManifest(dir){if(!fs.lstatSync(dir).isDirectory()||fs.realpathSync(dir)!==dir)throw Error('unsafe order folder');const m=path.join(dir,'order.json');if(!fs.lstatSync(m).isFile()||fs.realpathSync(m)!==m)throw Error('unsafe manifest');const v=JSON.parse(fs.readFileSync(m,'utf8'));if(v.tenant!==tenant||!idOK(v.orderId)||path.basename(dir)!==v.orderId||!Object.hasOwn(ROUTES,v.route))throw Error('invalid manifest');return v}
 function locate(orderId){
  const hits=[]
  for(const d of fs.readdirSync(base,{withFileTypes:true})){
   if(!d.isDirectory()||!/^\d{2}-\d{2}-\d{4}$/.test(d.name))continue
   const day=d.name.slice(6)+'-'+d.name.slice(3,5)+'-'+d.name.slice(0,2);dayFolder(day)
   for(const route of Object.keys(ROUTES))for(const bucket of ['','Hold','XX','تم الانتهاء']){
    const p=path.join(folder(day,route),bucket,orderId)
    if(fs.existsSync(p)){const m=readManifest(p);if(m.route!==route)throw Error('route mismatch');hits.push({p,day,route,bucket,m})}
   }
  }
  if(hits.length>1)throw Error('duplicate order requires review')
  return hits[0]
 }
 function move(src,dest){if(src===dest)return;if(fs.existsSync(dest))throw Error('destination collision');safeDir(path.dirname(dest));fs.renameSync(src,dest)}
 function candidate(id){const c=queue.getPrintCandidate(id,reviewRoot);return c?.tenant===tenant&&c.orderId===id&&c.mode==='OFFLINE_ONLY'&&Buffer.isBuffer(c.bytes)&&digest(c.bytes)===c.printSha256?c:null}
 function currentFile(entry,c){const f=path.join(entry.p,'print.png');return c&&entry.m.version===c.version&&entry.m.printSha256===c.printSha256&&fs.existsSync(f)&&fs.realpathSync(f)===f&&digest(fs.readFileSync(f))===c.printSha256}
 // Stage one approved print at most once; unapproved job folders have metadata
 // only. Pending design/approval stays in Hold; never guess route or overwrite.
 function stage({day,route,orderId}){
  if(!idOK(orderId))throw Error('invalid ID');if(typeof queue.list==='function'&&!queue.list().some(r=>r.id===orderId))throw Error('unknown order');ensureDay(day);const found=locate(orderId)
  if(found){
   if(found.route!==route)throw Error('route change needs review')
   if(['XX','تم الانتهاء'].includes(found.bucket))return {state:'DONE',path:found.p,existing:true}
   const c=candidate(orderId),rules=mediaRules(route),approved=!!c&&!rules.sheetMm&&!rules.requiresCutPair
   if(!found.bucket&&(!approved||!currentFile(found,c))){
    const dest=path.join(folder(found.day,route),'Hold',orderId);move(found.p,dest)
    return {state:'HOLD',path:dest,existing:true}
   }
   if(found.bucket==='Hold'&&approved){
    // Safe automatic promotion of first-time pending jobs. Preserve previously
    // approved/revoked artwork for operator review instead of overwriting it.
    const f=path.join(found.p,'print.png')
    if(!fs.existsSync(f)&&found.m.version===null){
     fs.writeFileSync(f,c.bytes,{flag:'wx'})
     fs.writeFileSync(path.join(found.p,'order.json'),JSON.stringify({...found.m,version:c.version,printSha256:c.printSha256}))
    }
    const updated={...found,m:readManifest(found.p)}
    if(currentFile(updated,c)){const dest=path.join(folder(found.day,route),orderId);move(found.p,dest);return {state:'READY',path:dest,existing:true}}
   }
   return {state:found.bucket==='Hold'?'HOLD':'READY',path:found.p,existing:true}
  }
  const c=candidate(orderId),rules=mediaRules(route)
  // This pilot only stages individual photo/sub print candidates. Sheet nesting
  // and paired print/cut require the approved final aggregate (not yet wired).
  const approved=!!c&&!rules.sheetMm&&!rules.requiresCutPair
  const f=path.join(folder(day,route),approved?'':'Hold',orderId),temp=fs.mkdtempSync(path.join(base,'.stage-'))
  const m={tenant,orderId,route,version:approved?c.version:null,printSha256:approved?c.printSha256:null}
  try{
   fs.writeFileSync(path.join(temp,'order.json'),JSON.stringify(m))
   if(approved)fs.writeFileSync(path.join(temp,'print.png'),c.bytes)
   move(temp,f)
  }finally{if(fs.existsSync(temp))fs.rmSync(temp,{recursive:true,force:true})}
  return {state:approved?'READY':'HOLD',path:f}
 }
 // Hold folders are carried too. Done aliases remain in original day. Existing
 // folders are moved atomically on same filesystem, never copied or overwritten.
 // Interrupted runs can be repeated; duplicate/unknown folders are reported.
 function rollover(from,to){
  if(to<=from)throw Error('forward dates required');ensureDay(from);ensureDay(to);const moved=[],review=[]
  for(const route of Object.keys(ROUTES))for(const bucket of ['','Hold']){
   const source=path.join(folder(from,route),bucket)
   for(const d of fs.readdirSync(source,{withFileTypes:true})){
    if(!bucket&&['Hold','XX','تم الانتهاء'].includes(d.name))continue
    const p=path.join(source,d.name)
    try{
     if(!d.isDirectory()||!idOK(d.name))throw Error('unregistered legacy file')
     const e=locate(d.name);if(!e||e.p!==p)throw Error('ambiguous order location')
     const ready=!bucket&&currentFile(e,candidate(d.name))
     const dest=path.join(folder(to,route),ready?'':'Hold',d.name)
     move(p,dest);moved.push({orderId:d.name,state:ready?'READY':'HOLD',from,to,route})
    }catch(err){review.push({route,entry:d.name,reason:err.message})}
   }
  }
  return {moved,review}
 }
 function markDone(orderId){
  if(!idOK(orderId))throw Error('invalid ID');const e=locate(orderId)
  if(!e)return false
  if(['XX','تم الانتهاء'].includes(e.bucket))return true
  if(e.bucket||!currentFile(e,candidate(orderId)))return false
  move(e.p,path.join(folder(e.day,e.route),'XX',orderId));return true
 }
 return {ensureDay,stage,rollover,markDone}
}
module.exports={ROUTES,dayFolder,cairoDay,mediaRules,planSheets,planDtf,priorityQueue,exceptionSummary,openDailySandbox}
