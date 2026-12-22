const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
const src=fs.readFileSync('extension/import.js','utf8').split('function displayBatch')[0]
const read=vm.runInNewContext(src+';snapshot',{location:{origin:'https://web.whatsapp.com'},document:{querySelector:q=>q===root?panel:null}})
let root='#main',panel=null
assert.equal(read().code,'WA1')
let nodes=[]
panel={closest:()=>null,querySelector:()=>null,querySelectorAll:()=>nodes}
assert.equal(read().code,'WA2')
function message(direction,text){
 const leaf={textContent:text,closest:()=>null}
 const el={closest:q=>q.includes(direction)?el:null,querySelector:()=>null,querySelectorAll:q=>q.includes('.selectable-text')?[leaf]:[]}
 return el
}
nodes=[message('.message-out','outgoing')]
assert.equal(read().code,'WA4')
nodes=[message('unknown','unverified')]
assert.equal(read().rows[0].review,true)
nodes=[message('unknown','')];assert.equal(read().code,'WA3')
const fallback=message('unknown','');fallback.matches=()=>true;fallback.getAttribute=()=>null;fallback.innerText='caption';nodes=[fallback];assert.equal(read().rows[0].text,'caption')
const outgoing=message('unknown','sent');outgoing.querySelector=q=>q.includes('msg-check')?{}:null;nodes=[outgoing];assert.equal(read().code,'WA4')
nodes=[message('.message-in','')]
assert.equal(read().code,'WA5')
nodes=[message('.message-in','first')]
assert.equal(read().rows[0].text,'first')
root='[role="main"]'
const incoming=message('false_','second')
nodes=[incoming,incoming,message('true_','outgoing')]
const result=read()
assert.equal(result.title,'')
assert.equal(result.rows.length,1)
assert.equal(result.rows[0].text,'second')
console.log('PASS reader fallback, direction, missing title, dedup, WA1–5')
