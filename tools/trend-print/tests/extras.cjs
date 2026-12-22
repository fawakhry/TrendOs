const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict')
const els={},$=id=>els[id]??=node()
function node(){return {children:[],style:{},append(o){this.children.push(o)},replaceChildren(){this.children=[]},remove(){this.hidden=true}}}
const rows=[{index:0,text:'تابلوه',images:[]},{index:0,images:[{src:'portrait'}]},{index:1,text:'بصمة\nس م',images:[]},{index:1,images:[{src:'sample'}]},{index:2,images:[{src:'letters'}]},{index:3,text:'محتاجها النهارده',images:[]},{index:4,images:[{src:'outside'}]}]
const ctx={document:{createElement:node},Image:class{},$,linked:'900001',batch:{rows},confirm:()=>true,say:()=>{}}
$('job').value=ctx.linked
let result
ctx.createItem=(...args)=>result=args
vm.runInNewContext(fs.readFileSync('extension/analysis.js','utf8'),ctx)
const items=[{product:'تابلوه',textIds:[1],printIds:[2],referenceIds:[],caption:'صباح الخير',instructions:'',missing:''},{product:'بصمة',textIds:[3],printIds:[],referenceIds:[4],caption:'مثال كبيرة وفوق مثال',instructions:'',missing:''}]
ctx.present({items},ctx.batch,new Set([1,2,3,4,5,6]))
const [review,photo,board]=$('proposals').children
assert.equal(review.children.length,5)
const [letters,more]=review.children.slice(-2)
const time=more.children[1]
assert.equal(letters.children[0].src,'letters')
assert.equal(letters.children.at(-2).value,'1:asset')
assert.equal(time.children.at(-2).value,'')
board.children.at(-1).onclick()
assert(!result)
const apply=letters.children.at(-1)
apply.onclick()
letters.children.at(-1).onclick()
board.children.at(-1).onclick()
assert(!result)
apply.onclick()
board.children.at(-1).onclick()
assert.equal(result[0],'بصمة')
assert.equal(result[1],rows[2].text)
assert.equal(result[2].length,0)
assert.equal(result[3][0].src,'sample')
assert.equal(result[6].caption,'')
assert.equal(result[7][0].src,'letters')
assert(!result[5].includes(rows[5]))
assert(!result[5].includes(rows[6]))
assert.equal(ctx.attachmentHint(rows[4],[items[1],items[1]],rows),null)
assert.equal(ctx.attachmentHint(rows[6],items,rows),null)
console.log('PASS orphan preview, scope, ambiguity, confirmation, undo, artwork vs reference, timing')
