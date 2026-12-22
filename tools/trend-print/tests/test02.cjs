global.window=global;global.top=global
const fs=require('fs'),assert=require('assert'),els={}
global.document={getElementById:id=>els[id]??={add(){},addEventListener(){},value:''},querySelector:()=>({getContext:()=>({fillRect(){},drawImage(){}})}),querySelectorAll:()=>[]}
global.Option=class{}
global.location={hash:'#900001-01'}
global.createImageBitmap=async()=>({width:300,height:200,close(){}})
eval(fs.readFileSync('extension/caption.js','utf8')+'\n'+fs.readFileSync('extension/print.js','utf8')+`
;(async()=>{
$('notes').value=['اسم تجريبي','تابلوه','٥٠*٧٠ حماية جلد','صباح الخير ❤️','الجملة بشريط أبيض من تحت الصورة'].join(String.fromCharCode(10))
$('guess').onclick();assert.equal($('size').value,'50x70');assert.equal($('caption').value,'صباح الخير ❤️')
$('caption').value='صباح الخير ❤️ الجمله بشريط ابيض من تحت الصوره'
$('pics').files=[{}];await $('render').onclick();assert.equal($('caption').value,'صباح الخير ❤️');assert(c.hidden)
$('caption').value='تعديل يدوي';$('guess').onclick();assert.equal($('caption').value,'تعديل يدوي');$('caption').value=''

$('notes').value='مج ٢٠×٩';$('guess').onclick();assert.equal($('size').value,'20x9')
$('pics').files=[{}];await $('render').onclick();assert.equal(c.width,2362);assert.equal(c.height,1063);assert($('save').disabled);$('ok').checked=true;$('ok').onchange();assert(!$('save').disabled);clear();assert($('save').disabled);console.log('PASS')
})()`)
