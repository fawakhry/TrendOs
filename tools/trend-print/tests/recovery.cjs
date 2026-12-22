const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const {reconcile,validate,analyze}=require('../bridge/analyze.cjs')
const image='data:image/jpeg;base64,AAAA'
const parts=Array.from({length:17},(_,i)=>({id:i+1,group:i+1,text:'متابعة'}))
parts[12].text='تابلوه ٥٠×٧٠\nصباح الخير'
parts[13].text='بصمه ٣٠*٤٠'
parts.push({id:21,group:13,image},{id:22,group:14,image},{id:23,group:15,image})
const one={product:'تابلوه',size:'50x70',caption:'صباح الخير',instructions:'',missing:'',textIds:[13],printIds:[21],referenceIds:[]}
const two={...one,product:'بصمة',size:'30x40',textIds:[14],printIds:[],referenceIds:[22]}
const plan={items:[one,two],timing:'',review:''}
function test(change){
 const data={...plan,items:[one,{...two,...change}]}
 assert.throws(()=>validate(structuredClone(data),parts))
 const safe=reconcile(data,parts)
 validate(structuredClone(safe),parts)
 assert.ok(safe.review)
 return safe.items
}
for(const patch of [{printIds:[99]},{printIds:[14]},{referenceIds:[22,22]},{printIds:[22]}]){
 const items=test(patch)
 assert.deepEqual(items[0],one)
 assert(items[1].needsReview)
 assert.equal(items[1].printIds.length,0)
}
const shared=test({referenceIds:[21,22]})
assert.deepEqual(shared[0].printIds,[])
assert.deepEqual(shared[1].referenceIds,[22])
assert.equal(test({textIds:[22]}).length,1)
assert.equal(test({textIds:[]}).length,1)
assert.equal(test({product:''}).length,1)
assert.deepEqual(reconcile({...plan,items:[one,{...two,textIds:[13,14]}]},parts).items[1].textIds,[13,14])
const elements={},ctx={$:id=>elements[id]??={},sizes:['50x70','30x40']}
vm.runInNewContext(['items','caption','analysis'].map(n=>fs.readFileSync('extension/'+n+'.js','utf8')).join('\n'),ctx)
const rows=parts.map(p=>({text:p.text||'',images:p.image?[{}]:[],index:p.group-1}))
const local=ctx.localPlan({rows},new Set(parts.map((_,i)=>i+1)))
assert.equal(local.items.length,2)
assert(local.items.every(it=>it.needsReview&&!it.printIds.length&&!it.referenceIds.length))
assert.equal(ctx.localPlan({rows},new Set([13])).items.length,1)
let calls=0
;(async()=>{
 const result=await analyze(parts,'mock',async()=>{calls++;return {ok:true,json:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({...plan,items:[one,{...two,printIds:[22]}]})}]}]})}})
 assert.equal(calls,1);assert.equal(result.items.length,2);assert.deepEqual(result.items[1].referenceIds,[])
 console.log('PASS 17 groups, sparse IDs, conflicts, missing IDs, shared text, offline scope, no paid retry')
})()
