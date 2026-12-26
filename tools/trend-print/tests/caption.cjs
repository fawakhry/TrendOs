const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
const ctx={};vm.runInNewContext(fs.readFileSync('extension/caption.js','utf8'),ctx)
const parse=ctx.parseCaption
const phrase='أجمل الأيام معاكم ❤️‍🩹'
const source='اسم تجريبي\nتابلوه\n٥٠*٧٠ حماية جلد\n'+phrase+'\nالجمله بشريط ابيض من تحت الصوره'
assert.equal(parse(source).text,phrase)
assert.equal(parse(phrase+' الجملة بشريط أبيض تحت الصورة').text,phrase)
assert.equal(parse('تابلوه 50×70 حماية جلد '+phrase+' الجمله بشريط ابيض من تحت الصوره').text,phrase)
assert.equal(parse('تابلوه 50×70\nنص أول\nنص ثان').text,'')
assert.equal(parse('مج 20×9 بدون كتابة').text,'')
assert.equal(parse('اكتب عليها أجمل يوم').text,'أجمل يوم')
const calls=[],g={measureText:t=>({width:t.length*Number(g.font.split(' ')[1].replace('px',''))*.6}),fillText:(...args)=>calls.push(args)}
assert(ctx.paintCaption(g,phrase,5906,8268,8268*.88))
assert(calls.every(a=>a.length===3));assert.equal(g.direction,'rtl')
console.log('PASS caption and natural aspect ratio')
