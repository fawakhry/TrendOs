const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const {payload,validate,analyze}=require('../bridge/analyze.cjs')
const {handle}=require('../bridge/host.cjs')
const input=[{id:1,group:1,text:'تابلوه ٥٠×٧٠ حماية جلد\nصباح الخير\nالجمله بشريط ابيض من تحت الصوره'},{id:2,group:1,image:'data:image/jpeg;base64,AAAA'},{id:3,group:2,image:'data:image/jpeg;base64,AAAA'}]
const plan={items:[{product:'تابلوه',size:'50x70',caption:'صباح الخير',instructions:'شريط أبيض',missing:'',textIds:[1],printIds:[2],referenceIds:[3]}],review:'',timing:''}
assert.equal(payload(input).store,false)
assert.throws(()=>payload([{id:1,group:2,image:'https://example.invalid'}]))
assert.throws(()=>validate(plan,input.slice(0,2)))
for(const a of [{referenceIds:[2]},{printIds:[1]},{printIds:[22]},{textIds:[2]}]){
 assert.throws(()=>validate({...plan,items:[{...plan.items[0],...a}]},input))
}
const context={document:{createElement:()=>node()},Image:class{},$:id=>elements[id]??=node(),confirm:()=>true}
const elements={}
function node(){return {style:{},children:[],append(o){this.children.push(o)},replaceChildren(){this.children=[]}}}
const rows=input.map((p,i)=>({index:p.group-1,images:p.image?[{src:p.image}]:[],text:p.text,box:{}}))
context.batch={rows};context.linked='900001';context.$('job').value=context.linked
let prepared
context.createItem=(...a)=>{prepared=a}
vm.runInNewContext(fs.readFileSync('extension/analysis.js','utf8'),context)
assert.equal(context.availableParts(context.batch,1,1).length,2)
context.present(plan,context.batch,new Set([1,2,3]))
context.$('proposals').children[0].children.at(-1).onclick()
assert.equal(prepared[2][0],rows[1].images[0]);assert.equal(prepared[3][0],rows[2].images[0])
;(async()=>{
 const sample={action:'analyze',parts:input}
 assert.equal((await handle(sample,()=>null)).error,'key')
 const run=(parts,key)=>analyze(parts,key,async(url,options)=>{
  assert.equal(url,'https://api.openai.com/v1/responses');assert(!options.body.includes('mock_key'))
  return {ok:true,json:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(plan)}]}]})}
 })
 const res=await handle(sample,()=>'mock_key',run)
 assert.deepEqual(res,{ok:true,plan})
 console.log('PASS AI response, scope, photo roles, no key in payload, native bridge handler')
})()
prepared=null
context.present(plan,context.batch,new Set([1,2,3]),new Set([1,2,3]),true)
assert.equal(prepared[0],'تابلوه')
assert.equal(prepared[2][0].src,rows[1].images[0].src)
console.log('PASS automatic preparation from plan')
