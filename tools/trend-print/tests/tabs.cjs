const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict')
let button,listener,wa=0,urls=[]
const ctx={chrome:{runtime:{sendMessage:id=>listener(id),onMessage:{addListener:f=>listener=f},getURL:s=>'chrome-extension://test/'+s},tabs:{create:t=>urls.push(t.url)},action:{onClicked:{addListener(){}}}},document:{body:{},querySelectorAll:()=>[{dataset:{},closest:()=>({cells:[{innerText:'900001-01'}]}),click:()=>wa++,after:x=>button=x}],createElement:()=>({})},MutationObserver:class{observe(){}},prompt:(s,v)=>v}
for(const file of ['worker.js','orders.js'])vm.runInNewContext(fs.readFileSync('extension/'+file,'utf8'),ctx)
for(let i=0;i<5;i++)button.onclick({preventDefault(){},stopPropagation(){}})
assert.deepEqual(urls,Array(5).fill('chrome-extension://test/print.html#900001-01'))
assert.equal(wa,0)
console.log('PASS: 5 designer opens, 0 WhatsApp clicks')
