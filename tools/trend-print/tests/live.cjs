// Explicit opt-in only. Synthetic text, no local order data.
if(process.argv.includes('--live')){
 const {analyze}=require('../bridge/analyze.cjs')
 analyze(['تابلوه ٥٠×٧٠ حماية جلد\nصباح الخير\nالجملة بشريط أبيض من تحت الصورة','بصمة ٣٠×٤٠ إطار أبيض','لو تجهز النهارده','بكام الجرنان؟'].map((text,i)=>({id:i+1,group:i+1,text})),process.env.OPENAI_API_KEY).then(p=>console.log({count:p.items.length,caption:p.items.some(x=>x.caption==='صباح الخير'),sizes:p.items.map(x=>x.size).filter(x=>/^\d+x\d+$/.test(x)),timing:!!p.timing})).catch(e=>{console.log(/^(http\d+|quota|incomplete|mapping|format|key)$/.test(e.message)?e.message:'network or response error');process.exitCode=1})
}
