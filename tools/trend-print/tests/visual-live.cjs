// Explicit opt-in. Tiny synthetic image fixture, no customer files.
if(process.argv.includes('--live')){
const {analyze}=require('../bridge/analyze.cjs')
const image='data:image/jpeg;base64,'+require('node:fs').readFileSync(0).toString('base64')
analyze([{id:1,group:1,text:'تابلوه 30×40 اطبع الصورة المرفقة زي ما هي'},{id:2,group:1,image},{id:3,group:2,text:'بصمة 20×30 محتاجة نموذج'}],process.env.OPENAI_API_KEY).then(p=>console.log({items:p.items.length,matched:p.items.some(i=>i.printIds.includes(2)&&i.size==='30x40')})).catch(e=>{console.log(/^(http\d+|quota|incomplete|mapping|format|key)$/.test(e.message)?e.message:'network or response error');process.exitCode=1})
}
