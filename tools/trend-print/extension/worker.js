function openJob(id=''){chrome.tabs.create({url:chrome.runtime.getURL('print.html#'+id)})}
chrome.action.onClicked.addListener(()=>openJob())
chrome.runtime.onMessage.addListener(id=>{if(/^\d{1,12}(-\d+)?$/.test(id)) openJob(id)})

if(chrome.alarms){
 const page=chrome.runtime.getURL('agent.html')
 async function ensureAgent(){
  if(!(await chrome.storage.local.get('agentOn')).agentOn)return
  const tabs=chrome.runtime.getContexts?(await chrome.runtime.getContexts({contextTypes:['TAB'],documentUrls:[page]})).map(t=>({url:t.documentUrl})):await chrome.tabs.query({})
  if(!tabs.some(t=>t.url===page||t.pendingUrl===page))await chrome.tabs.create({url:page,active:false})
  else await chrome.runtime.sendMessage({wakeTrend:true}).catch(()=>{})
 }
 async function schedule(){
  if((await chrome.storage.local.get('agentOn')).agentOn){
   await chrome.alarms.create('trend-inbox',{periodInMinutes:1})
   await ensureAgent()
  }else await chrome.alarms.clear('trend-inbox')
 }
 chrome.alarms.onAlarm.addListener(a=>{if(a.name==='trend-inbox')ensureAgent()})
 chrome.storage.onChanged.addListener((d,area)=>{if(area==='local'&&d.agentOn)schedule()})
 chrome.runtime.onStartup.addListener(schedule)
 chrome.runtime.onInstalled.addListener(schedule)
}
