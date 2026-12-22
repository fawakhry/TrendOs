function openJob(id=''){chrome.tabs.create({url:chrome.runtime.getURL('print.html#'+id)})}
chrome.action.onClicked.addListener(()=>openJob())
chrome.runtime.onMessage.addListener(id=>{if(/^\d{1,12}(-\d+)?$/.test(id)) openJob(id)})
