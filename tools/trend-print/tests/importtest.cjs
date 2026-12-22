const fs=require('fs'),assert=require('assert'),els={}
const $=id=>els[id]??={value:'',addEventListener(k,f){this[k]=f},replaceChildren(){},append(){},querySelectorAll(){return [{value:0}]},click(){}}
const chrome={permissions:{request:async()=>true},tabs:{query:async()=>[{id:1}]},scripting:{executeScript:async({func})=>[{result:func()}]}}
global.DataTransfer=class{files=[];items={add:f=>this.files.push(f)}}
const location={origin:"https://web.whatsapp.com"}
const document={createElement:()=>({append(){},getContext:()=>({drawImage(){}}),toDataURL:()=>'data:image/png;base64,AAAA'}),createTextNode:s=>s,querySelector:()=>({querySelector:()=>({querySelector:()=>({title:'Test'})}),querySelectorAll:()=>[{querySelector:()=>null,querySelectorAll:k=>k==='img'?[{naturalWidth:500,naturalHeight:600,closest:()=>null}]:[{parentElement:{closest:()=>null},innerText:'مج ٢٠×٩'}]}]})}
global.Image=class{}
const confirm=()=>true,clear=()=>{}
eval(fs.readFileSync('extension/import.js','utf8')+`
;(async()=>{
$('job').value='900001-01';await $('read').onclick();assert.equal(batch.rows.length,1)
$('use').onclick();assert.equal($('pics').files.length,1);assert.equal($('notes').value,'مج ٢٠×٩')
$('job').input();assert.equal($('notes').value,'');assert.equal($('pics').value,'')
await $('read').onclick();$('job').value='999';$('use').onclick();assert.equal(batch,null)
chrome.tabs.query=async()=>[{id:1},{id:2}];await $('read').onclick();assert.equal(batch,null)
console.log('IMPORT PASS')
})()`)
