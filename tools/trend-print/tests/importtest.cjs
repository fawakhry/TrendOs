const fs=require('fs'),assert=require('node:assert/strict'),vm=require('vm')
const elements={}
function node(){
 return {children:[],value:'',addEventListener(k,f){this[k]=f},setAttribute(){},add(){},append(...a){this.children.push(...a)},replaceChildren(){this.children=[]},querySelectorAll(){return boxes},click(){}}
}
const $=id=>elements[id]??=node()
const img={src:'data:image/png;base64,AAAA',w:600,h:400}
const rows=[{review:true,text:'تابلوه ٥٠×٧٠',images:[img]},{text:'بصمة ٣٠×٤٠',images:[img]},{text:'تم حذف هذه الرسالة',images:[]}]
let boxes=[],tabs=[{id:1}]
const ctx={$,window:global,document:{createElement:node,createTextNode:t=>t},Option:class{},Image:class{},prompt:(_,v)=>v,confirm:()=>true,chrome:{permissions:{request:async()=>true},tabs:{query:async()=>tabs},scripting:{executeScript:async()=>[{result:{title:'demo',rows}}]}}}
ctx.window={};ctx.window.top=ctx.window
vm.runInNewContext(['items','reader','import'].map(s=>fs.readFileSync('extension/'+s+'.js','utf8')).join('\n'),ctx)
function box(value,role){return {value,parentElement:{querySelector:()=>({value:role}),append(){}}}}
;(async()=>{
 assert.equal(ctx.classify('جرنان ينفع؟'),'استفسار محتمل')
 assert.equal(ctx.classify('حفر ليزر'),'مراجعة القسم')
 assert.equal(ctx.classify(rows[0].text),'تابلوه • 50x70')
 assert.equal(ctx.pieces(rows).length,4)
 Object.assign(ctx,{DataTransfer:class{files=[];items={add:f=>this.files.push(f)}},File,Event,atob,MutationObserver:class{observe(){}}})
 $('job').value='900001-01'
 $('notes').value='تابلوه ٥٠×٧٠\nبصمة ٣٠×٤٠';$('manual').onclick();assert.equal($('list').children.length,2);$('cancel').onclick()
 tabs.push({id:2});await $('read').onclick();assert.match($('status').textContent,/واحدة/);tabs.pop();await $('read').onclick()
 boxes=[box(0),box(1,'print')];$('use').onclick();assert.equal($('items').children.length,0)
 for(const line of $('list').children.slice(0,2)){const mark=line.children.find(n=>n.type==='button');mark.onclick();mark.onclick();assert.equal(mark.textContent,'من العميل');mark.onclick()}
 boxes=[box(0),box(1,'')]
 $('use').onclick();assert.equal($('items').children.length,0)
 boxes=[box(0),box(1,'print')]
 $('use').onclick();assert(boxes.every(b=>b.disabled))
 boxes=[box(2),box(3,'ref')]
 $('use').onclick()
 const cards=$('items').children
 assert.equal(cards.length,2)
 assert.equal(cards[0].children.at(-1).src,'print.html#900001-01-P01')
 assert.equal(cards[1].children.at(-1).src,'print.html#900001-01-P02')
 assert.match(cards[1].children[0].textContent,/0 صور طباعة/)
 assert.equal(cards[0].children.length,3)
 assert.equal(cards[1].children.length,4)
 assert.equal($('read').disabled,true)
 rows.push({text:'مج ٢٠×٩',images:[img]})
 ctx.displayBatch({title:'demo',rows},$('job').value)
 boxes=[box(4)]
 ctx.confirm=()=>false
 $('use').onclick();assert.equal(cards.length,2)
 ctx.confirm=()=>true
 $('use').onclick();assert.equal(cards.length,3)
 const frame=cards[2].children.at(-1),button=cards[2].children.at(-2)
 let invalidated=0
 const form={pics:{files:[],dispatchEvent:e=>{if(e.type==='input')invalidated++}},job:{value:'900001-01-P03'},notes:{},guess:{click(){}},ok:{checked:false}}
 frame.contentDocument={getElementById:id=>form[id],querySelector:()=>({hidden:true}),addEventListener(){}}
 frame.onload()
 assert.equal(form.pics.files.length,0)
 boxes=[box(5,'ref')];button.onclick();assert.equal(form.pics.files.length,0)
 boxes=[box(5,'print')];button.onclick();assert.equal(form.pics.files.length,1)
 assert.equal(invalidated,1);assert.equal(form.notes.value,'مج ٢٠×٩')
 button.onclick();assert.equal(form.pics.files.length,1)
 assert.equal(form.pics.files[0].type,'image/png')
 console.log('PASS: delayed attachment, reject reference, preserve notes, invalidate proof, reject reuse')
 console.log('PASS: split, reference exclusion, unresolved role, deleted messages, multiple tabs')
})()
