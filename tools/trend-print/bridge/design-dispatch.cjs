'use strict'
// Queue adapter for the local renderer. Asset resolver must be an authorized
// original-media adapter; this file never accesses WhatsApp, OpenAI or printers.
const {execFileSync}=require('node:child_process')
const {mkdtempSync,writeFileSync,rmSync}=require('node:fs')
const {tmpdir}=require('node:os'),path=require('node:path')
function createLocalDesigner({resolveAssets,sourceRoot,reviewRoot,python='python3',font}){
 if(typeof resolveAssets!=='function'||!path.isAbsolute(sourceRoot)||!path.isAbsolute(reviewRoot))throw Error('explicit roots and resolver required')
 return async function design(job){
  let resolved
  try{resolved=await resolveAssets(job)}catch{return {state:'HOLD',reason:'تعذر ربط صور التنفيذ الأصلية'}}
  if(!resolved||resolved.layoutVerified!==true||!Array.isArray(resolved.assets))return {state:'HOLD',reason:'أدوار الصور والتوزيع تحتاج مراجعة'}
  const sourceIds=new Set(job.plan.media.map(x=>x.messageId))
  // Every original must reference a known incoming media message, not a template
  // reference, another chat, or an arbitrary local file.
  if(!resolved.assets.length||resolved.assets.some(a=>a.role!=='print'||!sourceIds.has(a.message_id)))return {state:'HOLD',reason:'مرفق غير مرتبط بالطلب أو دوره غير مؤكد'}
  if(resolved.caption&&(!job.plan.notes.includes(resolved.caption)||resolved.captionVerified!==true))return {state:'HOLD',reason:'العبارة لا تطابق نص الطلب المؤكد'}
  const product=job.plan.product==='مج'?'mug':job.plan.product==='تابلوه'?'collage':null
  if(!product)return {state:'HOLD',reason:'هذا المنتج يحتاج محرك تصميم تخصصي'}
  const temp=mkdtempSync(path.join(tmpdir(),'trend-render-request-'))
  try{
   const manifest={tenant:job.tenant,item:job.id,version:resolved.version||1,product,size_cm:job.plan.size.split('x').map(Number),
    caption:resolved.caption||'',caption_verified:resolved.captionVerified===true,layout_verified:true,assets:resolved.assets}
   const f=path.join(temp,'manifest.json');writeFileSync(f,JSON.stringify(manifest),{mode:0o600})
   const args=[path.join(__dirname,'../render/render_job.py'),f,'--source-root',sourceRoot,'--review-root',reviewRoot]
   if(font)args.push('--font',font)
   const output=execFileSync(python,args,{encoding:'utf8',timeout:120000,maxBuffer:100000})
   const result=JSON.parse(output)
   if(result.state!=='REVIEW'||result.tenant!==job.tenant||result.item!==job.id||result.version!==manifest.version||result.approval!==null)throw Error('invalid renderer result')
   return {state:'REVIEW',reason:'البروفة وملف الطباعة جاهزان للمراجعة؛ لم يتم الإرسال أو الاعتماد',plan:{...job.plan,render:result}}
  }catch(error){
   // The renderer's Hold result is safe to display; never leak file paths or raw stderr.
   try{const result=JSON.parse(String(error.stdout||''));if(result.state==='HOLD')return {state:'HOLD',reason:result.reason}}catch{}
   return {state:'HOLD',reason:'تعذر التصميم المحلي، راجع الطلب دون إعادة آلية'}
  }finally{rmSync(temp,{recursive:true,force:true})}
 }
}
module.exports={createLocalDesigner}
