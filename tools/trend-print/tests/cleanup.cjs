const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict')
const ctx={}
vm.runInNewContext(fs.readFileSync('extension/items.js','utf8'),ctx)
const rows=[
 {text:'tail-inic-play-arrow-filled\n\n0:12\n×1\nic-keyboard-voice-filled\nwds-ic-readم 5:50',images:[],fallback:true},
 {text:'اسم تجريبي\n0:10\n×1\n5:51 م',images:[],fallback:true},
 {text:'12:34 ص',images:[{src:'sample'}],fallback:true},
 {text:'تابلوه\n\n50×70\nموعد الساعة 7:30 م',images:[]},
 {text:'1×1',images:[]}
].map(ctx.cleanSnapshotRow)
const parts=ctx.pieces(rows)
assert.equal(parts.length,5)
assert(parts[0].voiceOnly&&parts[1].voiceOnly)
assert.equal(parts[2].images[0].src,'sample')
assert.equal(parts[2].index,2);assert.equal(parts[2].text,'')
assert.equal(parts[3].text,'تابلوه\n50×70\nموعد الساعة 7:30 م')
assert.equal(parts[4].text,'1×1')
console.log('PASS voice metadata, standalone image time, line cleanup, user text retained')
