function scan(){
 for(const b of document.querySelectorAll('.wa-open-chat:not([data-trend])')){
 b.dataset.trend='1'
 const a=document.createElement('button')
 a.type='button';a.textContent='تجهيز التصميم';a.style='background:#006b62;color:white;padding:8px;border-radius:10px'
 a.onclick=event=>{
 event.preventDefault()
 event.stopPropagation()
 const row=b.closest('tr')
 const id=prompt('راجع رقم الأوردر والبند قبل المتابعة',row?.cells[0]?.innerText.match(/\d+-\d+|\d+/)?.[0]||'')
 if(!id)return
 if(!/^\d{1,12}(-\d+)?$/.test(id))return alert('استخدم أرقام إنجليزية وشرطة فقط')
 chrome.runtime.sendMessage(id)
 }
 b.after(a)
 }}
scan();new MutationObserver(scan).observe(document.body,{childList:true,subtree:true})
