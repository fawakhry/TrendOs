'use strict'
function reviewIncoming(record,order){
 if(!/^\d{1,12}(-\d+)?$/.test(order)||counter||batch)return
 $('job').value=order
 displayBatch({title:record.title,rows:record.rows},order)
 if(!batch)return
 if(record.tail.startsWith('false_')&&!record.peer.endsWith('@g.us'))batch.target={order,title:record.title,anchor:record.tail,tabId:record.tabId}
 const scope=new Set(batch.rows.map((_,i)=>i+1))
 if(record.plan?.items?.length)present(record.plan,batch,scope,scope,true)
 else localReview(batch,scope)
}
async function incomingPreview(rows,item){
 if(!sizes.includes(item.size)||item.needsReview)return null
 const assets=(item.assetIds||[]).map(id=>rows[id-1].images[0])
 const notes=item.textIds.map(id=>rows[id-1].text).join('\n')
 $('job').value='0'
 $('notes').value=notes
 $('size').value=item.size
 $('caption').value=item.caption||''
 transferPhotos($('pics'),item.printIds.map(id=>rows[id-1].images[0]),false)
 await initFingerprint(item.product,notes,assets)
 if(item.design)applyDesign(item.design,assets.length)
 if($('layout').value==='board'&&!assets.length)return null
 if($('layout').value!=='board'&&!$('pics').files.length)return null
 await $('render').onclick()
 return c.hidden?null:preview().toDataURL('image/jpeg',.85)
}
