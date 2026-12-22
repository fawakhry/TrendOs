const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const {analyze,reconcile}=require('../bridge/analyze.cjs')
const image='data:image/jpeg;base64,AAAA'
const parts=[{id:1,group:1,text:'بصمة 30x40\nمها في الأعلى وسالم تحت\n١٠ ديسمبر ٢٠٢٨\nس م'},{id:2,group:1,image},{id:3,group:2,image},{id:4,group:3,text:'تابلوه 50x70'},{id:5,group:3,image},{id:6,group:3,image}]
const design={frame:'arch',palette:'navy',emphasis:'lower',upper:'مها',lower:'سالم',dateA:'١٠ ديسمبر ٢٠٢٨',dateB:'',dedication:'',slots:[]}
const board={product:'بصمة',size:'30x40',caption:'',missing:'',instructions:'',printIds:[],textIds:[1],referenceIds:[2],assetIds:[3],design}
const collage={...board,product:'تابلوه',size:'50x70',textIds:[4],referenceIds:[],assetIds:[],printIds:[5,6],design:{...design,upper:'',lower:'',dateA:'',slots:[{id:6,x:0,y:70,w:100,h:30},{id:5,x:0,y:0,w:100,h:70}]}}
const plan={items:[board,collage],review:'',timing:''}
let calls=0
;(async()=>{
 const result=await analyze(parts,'mock',async(_,opt)=>{
  calls++
  const body=JSON.parse(opt.body)
  const fields=body.text.format.schema.properties.items.items.required
  assert(fields.includes('assetIds')&&fields.includes('design'))
  assert.equal(body.input[0].content.filter(v=>v.type==='input_image').length,4)
  return {ok:true,json:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(plan)}]}]})}
 })
 assert.equal(calls,1)
 const rows=parts.map(p=>({index:p.group-1,text:p.text||'',images:p.image?[{src:'fixture'+p.id}]:[],box:{}}))
 const items=[],elements={},$=key=>elements[key]??={value:'',append(){},replaceChildren(){}}
 const ctx={$,document:{createElement:()=>({style:{},append(){},replaceChildren(){}})},linked:'990001',batch:{rows},Image:class{},createItem:(...a)=>items.push(a)}
 $('job').value=ctx.linked
 vm.runInNewContext(['design','analysis'].map(s=>fs.readFileSync('extension/'+s+'.js','utf8')).join('\n'),ctx)
 const scope=new Set(parts.map(p=>p.id))
 ctx.present(result,ctx.batch,scope,scope,true)
 assert.equal(items.length,2)
 assert.equal(items[0][7][0].src,'fixture3')
 assert.equal(items[0][3][0].src,'fixture2')
 assert.equal(items[0][2].length,0)
 assert.equal(items[1][2].length,2)
 $('layout').value='board'
 ctx.applyDesign(items[0][6].design,1)
 assert.equal($('upper').value,'مها')
 assert.equal(ctx.boardStyle().frame,'arch')
 ctx.applyDesign(items[1][6].design,0)
 assert.equal(ctx.photoSlot(0,2,1000,1000).h,700)
 assert.equal(ctx.photoSlot(1,2,1000,1000).cy,850)
 const bad=structuredClone(plan)
 bad.items[0].design.upper='اسم من صورة المرجع'
 bad.items[0].assetIds=[2]
 bad.items[1].design.slots[0].y=60
 const checked=reconcile(bad,parts)
 assert(checked.items[0].needsReview)
 assert.equal(checked.items[0].design.upper,'')
 assert(!checked.items[0].assetIds.length&&!checked.items[0].referenceIds.length)
 assert(!checked.items[1].design.slots.length)
 console.log('PASS one mocked vision call to two drafts, original monogram, reference isolation, collage layout and rejection of conflicts')
})()
