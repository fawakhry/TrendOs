const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
const ctx={chrome:{storage:{local:{}}},document:{},Date}
const read=name=>fs.readFileSync('extension/'+name+'.js','utf8')
vm.runInNewContext(['items','caption','agent-core'].map(read).join('\n')+'\n'+read('agent').split('init().catch')[0],ctx)
const test=(text,n=1)=>[{text,images:Array.from({length:n},(_,i)=>({src:'mock'+i}))}]
const plan=text=>ctx.propose(test(text)).items
assert.equal(plan('عاوز مج 20*9')[0].size,'20x9')
assert.equal(plan('عايز تابلوه 30×40')[0].size,'30x40')
for(const text of ['عاوز تابلوه 30×40 زي الصورة دي','عاوز تابلوه 30×40 نفس التصميم اللي في الصورة','عاوز الغي تابلوه 30×40','عاوز صور شخصية 4×6 خلفية بيضاء','عاوز تابلوه 12×34','عاوز تابلوه 0×40','عاوز تصميم DTF 25×25 بدون ارضية'])assert.equal(plan(text).length,0,text)
for(const text of ['عاوز مج 20×9\nبدون تغيير ملامح','عاوز تابلوه 30×40 من غير تغيير ملامح'])assert.equal(plan(text)[0].caption,'',text)
for(const text of ['عايز تابلوه 12×34','عايز تابلوه 0×40']){const s=ctx.servicePlan(test(text),'1@lid');assert(!s.auto&&!s.ai)}
assert.equal(ctx.propose(test('عاوز تابلوه 40×50',10)).items.length,0)
console.log('PASS Egyptian print-order fixtures: mug, collage, missing/unsupported sizes, references, cancellation, retouching, instructions not printed as captions, DTF review')
const {payload,validate}=require('../bridge/analyze.cjs')
const requestParts=[{id:1,group:1,text:'عاوز مج 20×9 بدون تغيير ملامح'}]
assert(payload(requestParts).instructions.includes('عدم تغيير ملامح الأشخاص'))
const bad={items:[{product:'مج',size:'20x9',caption:'بدون تغيير ملامح',instructions:'',missing:'',textIds:[1],printIds:[],referenceIds:[]}],review:'',timing:''}
const clean=validate(bad,requestParts)
assert.equal(clean.items[0].caption,'')
assert.equal(clean.items[0].needsReview,true)
console.log('PASS playbook guidance is wired into candidate AI request and unsafe caption is rejected')
