const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm')
const field={},$=id=>field[id]??={value:'',add(){},addEventListener(){},files:[]}
const texts=[]
const g=new Proxy({measureText:()=>({width:150}),fillText:s=>texts.push(s)},{get:(a,k)=>a[k]||(()=>{})})
const canvas={getContext:()=>g}
const ctx={document:{getElementById:$,querySelector:()=>canvas,querySelectorAll:()=>[]},location:{hash:'#999-P01'},Option:class{},window:{}}
vm.runInNewContext(['caption','fingerprint','print','delivery'].map(x=>fs.readFileSync('extension/'+x+'.js','utf8')).join('\n'),ctx)
;(async()=>{
$('art').hidden=true
$('notes').value='س م\nسالم كبيره وفوق مها\n١٠ ديسمبر ٢٠٢٨\n١٥ رجب١٤٥٠هـ\nبصمه ٣٠*٤٠'
$('guess').onclick()
assert.equal($('layout').value,'board')
assert.equal($('upper').value,'مها')
assert.equal($('lower').value,'سالم')
assert.equal($('dateB').value,'١٥ رجب١٤٥٠هـ')
await $('render').onclick()
assert(canvas.hidden&&$('sendProof').disabled)
assert.match($('info').textContent,/صورة الحروف/)
$('plainMark').checked=true
await $('render').onclick()
assert.equal(canvas.width,3543);assert.equal(canvas.height,4724)
assert(!canvas.hidden&&texts.includes('س م')&&texts.includes('١٠ ديسمبر ٢٠٢٨'))
assert(!texts.some(s=>s.includes('وفوق')))
$('upper').value=''
await $('render').onclick()
assert(canvas.hidden&&$('sendProof').disabled&&$('save').disabled)
let clicked=0,pasted=0,anchor='false_123@lid_abc',name='demo'
const target={anchor,title:name}
const editor={isConnected:true,textContent:'',focus(){},dispatchEvent(){pasted++}}
const main={querySelector:q=>q==='header'?{querySelector:()=>null,innerText:name}:q.includes('contenteditable')?editor:null,querySelectorAll:()=>[{closest:()=>null,getAttribute:()=>anchor}]}
const panel={contains:()=>true,querySelector:()=>null,querySelectorAll:q=>q==='img'?[{naturalWidth:150,naturalHeight:210}]:[]}
const send={closest:q=>q.startsWith('button')?{click(){clicked++},isConnected:true}:panel,getClientRects:()=>[1]}
let altered=true,drawn
const pixels={drawImage:i=>drawn=i,getImageData:()=>({data:[altered&&drawn.naturalWidth?0:1]})}
Object.assign(ctx,{atob,File,ClipboardEvent:class{},Image:class{width=150;height=210;async decode(){}},DataTransfer:class{items={add(){}}},setTimeout:f=>f(),document:{querySelector:q=>q==='#main'?main:null,querySelectorAll:()=>[send],createElement:()=>({getContext:()=>pixels})}})
const run=()=>ctx.deliverProof(target,'data:image/png;base64,YQ==')
name='different';assert.equal(await run(),'chat')
name='demo';anchor='false_124@lid_abc';assert.equal(await run(),'chat')
anchor=target.anchor;editor.textContent='draft';assert.equal(await run(),'busy');assert.equal(pasted,0)
editor.textContent='';assert.equal(await run(),'staged');assert.equal(clicked,0)
altered=false;assert.equal(await run(),'clicked');assert.equal(clicked,1)
console.log('PASS board without photos, names, dates, reset, wrong title/anchor, existing draft, pixel mismatch, matched mock preview')
})()
