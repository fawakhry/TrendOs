'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {run, normalize, classify, verifiedQuote} = require('../roles/whatsapp.cjs');

const message=(id='m1',text='عايز اطبع ورق',extra={})=>({id,text,direction:'inbound',...extra});
const hash='a'.repeat(64);
const order={id:'o1',customer:'عميل اختبار',category:'print',requirements:{
  explicit:true,widthCm:9,heightCm:6,quantity:1,material:'كوشيه'},readyFileProvided:true,currentArtifactHash:hash};
const asset={id:'a1',orderId:'o1',role:'print',validated:true,printReady:true,hash,sizeBytes:50,widthCm:9,heightCm:6};
const rules={flyCustomers:['عميل اختبار'],prices:{sticker:{approved:true,approvalVersion:'p1',price:17,currency:'EGP',
  unit:'sheet',options:'بدون قص',pieceUnit:'piece',piecesPerUnit:50,rounding:'ceil'}}};

test('normalize Egyptian numerals and bidi controls, classify laser vs print and mixed',()=>{
 assert.equal(normalize('إستيكر ٤×٤'), 'استيكر 4×4');
 assert.equal(classify('عايز حفر ليزر').category,'laser');
 assert.equal(classify('ورق كوشيه').category,'print');
 assert.equal(classify('حفر ليزر وطباعة').ambiguous,true);
});
test('duplicate message once; contradictory duplicate is held',()=>{
 let result=run({order,messages:[message(),message()]});
 assert.equal(result.findings[0].deduplicated,1);
 assert.equal(result.actions.length,1);
 result=run({order,messages:[message(),message('m1','تعديل')]});
 assert.equal(result.status,'hold');assert.equal(result.actions.length,0);
});
test('previously processed and already replied messages are no-op',()=>{
 assert.equal(run({order,messages:[message()],processedMessageIds:['m1']}).actions.length,0);
 assert.equal(run({order,messages:[message(),{id:'out1',text:'تمام',direction:'outbound',replyToMessageId:'m1'}]}).actions.length,0);
});
test('stop cross-order and cross-customer collisions',()=>{
 assert.equal(run({order,messages:[message('m1','اطبع',{orderId:'other'})]}).status,'hold');
 assert.equal(run({order,messages:[message('m1','اطبع',{customerId:'p1'}),message('m2','اطبع',{customerId:'p2'})]}).status,'hold');
});
test('shop completion is no-op, not customer payment/delivery; customer like never marks complete',()=>{
 const done=run({order,rules,assets:[asset],messages:[message('m1','اطبع',{shopCompleted:true,reactionBy:'shop'})]});
 assert.equal(done.actions[0].type,'completed_noop');
 assert.equal(done.actions[0].payload.notDeliveryOrPayment,true);
 const customer=run({order:{...order,readyFileProvided:false},rules,messages:[message('m1','👍',{shopCompleted:true,reactionBy:'customer'})]});
 assert.notEqual(customer.actions[0].type,'completed_noop');assert.equal(customer.status,'hold');
});
test('new inbound after completed message still handled',()=>{
 const result=run({order,rules,assets:[asset],messages:[message('m1','اطبع',{shopCompleted:true}),message('m2','اطبع')]});
 assert.equal(result.actions[0].type,'print_intake_review');
 assert.equal(result.status,'ok');
});
test('fly customer only with explicit exact validated artifact hash/dims and requirements',()=>{
 let result=run({order,rules,assets:[asset],messages:[message()]});
 assert.equal(result.actions[0].type,'print_intake_review');assert.equal(result.actions[0].payload.stillRequiresSupervisor,true);
 for(const broken of [{...asset,hash:'b'.repeat(64)},{...asset,role:'reference'},{...asset,sizeBytes:0},{...asset,widthCm:8},{...asset,validated:false}]){
   result=run({order,rules,assets:[broken],messages:[message()]});
   assert.equal(result.status,'hold');assert.ok(!result.actions.some(a=>a.type==='print_intake_review'));
 }
 assert.equal(run({order:{...order,customer:'عميل اختبار 2'},rules,assets:[asset],messages:[message()]}).status,'hold');
 assert.equal(run({order:{...order,requirements:{...order.requirements,explicit:false}},rules,assets:[asset],messages:[message()]}).status,'hold');
});
test('revision/cancellation halts ready-file route',()=>{
 for(const text of ['الغي الطلب','عدل الاسم','متطبعش']){
 const result=run({order,rules,assets:[asset],messages:[message('m1',text)]});
 assert.equal(result.status,'hold');assert.ok(!result.actions.some(a=>a.type==='print_intake_review'));}
});
test('approved quote with exact quantity conversions, explicit version and no send',()=>{
 let result=run({order:{...order,quoteRequest:{priceKey:'sticker',quantity:121,unit:'piece',options:'بدون قص'}},rules,messages:[message('m1','السعر كام؟')]});
 assert.equal(result.status,'ok');assert.equal(result.actions[0].type,'draft_reply');
 assert.equal(result.actions[0].payload.amount,51);assert.equal(result.actions[0].payload.approvalVersion,'p1');
 assert.equal(result.actions[0].payload.proposalOnly,true);
});
test('unverified prices, mismatched options, units missing, expired rule all hold',()=>{
 const quoteOrder={...order,quoteRequest:{priceKey:'sticker',quantity:1,unit:'sheet',options:'بدون قص'}};
 assert.equal(verifiedQuote(quoteOrder,{prices:{sticker:{...rules.prices.sticker,approved:false}}}),null);
 assert.equal(verifiedQuote(quoteOrder,{prices:{sticker:{...rules.prices.sticker,approvalVersion:''}}}),null);
 assert.equal(verifiedQuote({...quoteOrder,quoteRequest:{...quoteOrder.quoteRequest,options:'بالقص'}},rules),null);
 assert.equal(verifiedQuote({...quoteOrder,quoteRequest:{...quoteOrder.quoteRequest,unit:'meter'}},rules),null);
 assert.equal(verifiedQuote(quoteOrder,{prices:{sticker:{...rules.prices.sticker,validUntil:'2026-01-01'}}},'2026-12-27'),null);
 assert.equal(run({order,messages:[message('m1','بكام؟')],rules}).status,'hold');
});
test('verified status fact only, no promises or extrapolation',()=>{
 let result=run({order:{...order,intent:'status'},messages:[message('m1','خلص ولا لسه؟')]});
 assert.equal(result.actions[0].type,'order_status_review');assert.equal(result.status,'hold');
 result=run({order:{...order,intent:'status',customerVerified:true,statusVerified:true,statusSource:'TrendOS',statusLabel:'هولد'},messages:[message('m1','خلص ولا لسه؟')]});
 assert.equal(result.actions[0].type,'draft_reply');assert.equal(result.actions[0].payload.verified,true);
});
test('design brief only ordinary ChatGPT, same order original and references separate',()=>{
 const designOrder={...order,intent:'design',readyFileProvided:false};
 const result=run({order:designOrder,messages:[message('m1','اعمل تصميم بالصورة بدون تغيير الملامح')],assets:[
 {id:'x',orderId:'o1',role:'original'}, {id:'y',orderId:'o1',role:'reference'}, {id:'z',orderId:'other',role:'original'}]});
 assert.equal(result.actions[0].type,'design_brief');
 assert.equal(result.actions[0].payload.destination,'ordinary_chatgpt');
 assert.deepEqual(result.actions[0].payload.originalIds,['x']);assert.deepEqual(result.actions[0].payload.referenceIds,['y']);
 assert.equal(run({order:designOrder,messages:[message('m1','اعمل تصميم')],assets:[{id:'x',orderId:'o1',role:'unknown'}]}).status,'hold');
 assert.equal(run({order:designOrder,messages:[message('m1','اعمل تصميم')],assets:[{id:'y',orderId:'o1',role:'reference'}]}).status,'hold');
});
test('ambiguous bare approval or financial/complaints hold, messages without ID not accepted',()=>{
 for(const text of ['تمام','دفعت عربون','عايز خصم','شكوى']){
  assert.equal(run({order,rules,assets:[asset],messages:[message('m1',text)]}).status,'hold');
 }
 assert.equal(run({messages:[{text:'اطبع',direction:'inbound'}]}).status,'hold');
});
