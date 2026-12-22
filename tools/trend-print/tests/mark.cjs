const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm')
const pixels=new Uint8ClampedArray(100*220*4).fill(255)
function ink(x,y,w,h){
 for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)pixels.fill(0,(j*100+i)*4,(j*100+i)*4+3)
}
ink(0,0,100,27);ink(10,210,90,10);ink(40,57,13,6)
ink(47,70,7,100);ink(22,88,54,9);ink(32,150,38,6)
const fields={},$=key=>fields[key]??={value:''}
let drawn
const g=new Proxy({measureText:()=>({width:100}),drawImage:(...args)=>drawn=args},{get:(o,k)=>o[k]||(()=>{})})
const ctx={$,g,c:{},clear(){},document:{createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data:pixels})}),toDataURL:()=>''})}}
vm.runInNewContext(fs.readFileSync('extension/fingerprint.js','utf8'),ctx)
const box=ctx.inkBox(pixels,100,220)
assert(box.y>27&&box.y<57&&box.y+box.height>169&&box.y+box.height<210)
Object.assign($('mark'),{naturalWidth:100,naturalHeight:220,decode:async()=>{}})
;(async()=>{
 await ctx.initFingerprint('بصمة','س م\nسالم كبيره وفوق مها',[{src:'test'}])
 $('size').value='30x40'
 assert($('useMark').checked)
 ctx.paintBoard()
 assert.equal(drawn[0],$('mark').cut);assert(drawn[0]!==$('mark'))
 $('cropMode').value='manual';$('cropTop').value='20';$('cropLeft').value='10'
 ctx.paintBoard();assert.equal(drawn[1],10);assert.equal(drawn[2],44)
 ink(0,90,100,10);assert.equal(ctx.inkBox(pixels,100,220),null)
 $('mark').cut=null;$('cropMode').value='auto';assert.throws(()=>ctx.paintBoard(),/القص اليدوي/)
 console.log('PASS artwork attached, detached accent retained, phone bars excluded, manual crop, ambiguous stop')
})()
