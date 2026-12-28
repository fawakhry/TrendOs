'use strict';

/**
 * Read-only WhatsApp intake policy. Receives already-authorized message metadata;
 * never opens a browser, sends a message, edits TrendOS, or accesses customer files.
 * Outputs are PROPOSALS for the supervisor, not permission to execute.
 */
const normalize = value => String(value ?? '')
  .replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) >= 1776 ? c.charCodeAt(0) - 1776 : c.charCodeAt(0) - 1632))
  .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/\s+/g, ' ').trim().toLowerCase();

const categories = new Set(['print', 'laser', 'other']);
const VALID_SHA = /^[a-f0-9]{64}$/i;
const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;
const whole = value => positive(value) && Number.isInteger(value);
const same = (a, b) => normalize(a) === normalize(b);
const clean = value => String(value ?? '').trim().slice(0, 200);
const has = (text, regex) => regex.test(normalize(text));

function classify(text, explicit) {
  const s = normalize(text);
  const found = [];
  if (/ليزر|حفر|فيكتور|\bdxf\b|\bez\s?cad\b|تقطيع خشب|قص خشب/.test(s)) found.push('laser');
  if (/طباعة|طباعه|تطبع|اطبع|كوشيه|كوشية|\bdtf\b|سبل[ي]?مشن|سبليميشن|تابلوه|استيكر|ستيكر|ميدالية|ميداليه|(?:^|\s)مج(?:\s|$)|صور|كارت|كروت|ديجيتال|ديجتال|فوتو|لامينيشن|هودي|تيشرت|مقاس\s*\d/.test(s))
    found.push('print');
  const label = categories.has(explicit) ? explicit : null;
  if (found.length > 1 || (label && found.length && label !== found[0])) return {category: null, ambiguous:true};
  return {category: label || found[0] || null, ambiguous:false};
}

function verifiedQuote(order, rules, now) {
  const req = order.quoteRequest;
  if (!req || !clean(req.priceKey) || !whole(req.quantity) || !clean(req.unit)) return null;
  const catalog = rules.prices;
  // Must be structured, explicitly approved, canonical priced product. Numeric
  // historical snippets are intentionally not recognized as price authority.
  const rule = Array.isArray(catalog)
    ? catalog.find(e => e && e.key === req.priceKey)
    : catalog && Object.hasOwn(catalog, req.priceKey) ? catalog[req.priceKey] : null;
  if (!rule || rule.approved !== true || !positive(rule.price) || !clean(rule.unit) ||
      !same(rule.currency, 'EGP') || (typeof rule.approvalVersion !== 'string' && !whole(rule.approvalVersion)) || !clean(rule.approvalVersion)) return null;
  if (rule.validUntil) {
    const ts = Date.parse(rule.validUntil);
    const at = now ? Date.parse(now) : Date.now();
    if (!Number.isFinite(ts) || !Number.isFinite(at) || ts < at) return null;
  }
  // Cut, protection and other options cannot silently receive the base price.
  const reqOptions = normalize(req.options || '');
  if (normalize(rule.options || '') !== reqOptions) return null;
  let count = req.quantity;
  if (!same(req.unit, rule.unit)) {
    if (same(req.unit, rule.pieceUnit) && whole(rule.piecesPerUnit) &&
        rule.rounding === 'ceil') {
      count = Math.ceil(req.quantity / rule.piecesPerUnit);
    } else return null;
  }
  const total = Math.round(rule.price * count * 100) / 100;
  if (!Number.isFinite(total) || total <= 0) return null;
  return {
    amount: total, currency: 'EGP', quantity: req.quantity,
    quantityUnit: req.unit, chargeUnits: count, chargeUnit: rule.unit,
    priceKey: req.priceKey, approvalVersion:rule.approvalVersion, approvedRule: true,
    text: `التكلفة ${total} جنيه حسب البند المعتمد (${count} ${rule.unit} × ${rule.price} جنيه)${reqOptions ? '، ' + req.options : ''}.`,
  };
}

function verifiedFly(order, assets, rules) {
  if (!order.customer || !order.id || !Array.isArray(rules.flyCustomers) ||
      !rules.flyCustomers.some(name => typeof name === 'string' && same(name, order.customer))) return null;
  const r = order.requirements || {};
  if (!positive(r.widthCm) || !positive(r.heightCm) || !whole(r.quantity) || !clean(r.material) ||
      r.explicit !== true || order.readyFileProvided !== true) return null;
  // Never infer print vs reference from images, name, extension or a customer's
  // fly-list status. Require upstream validation of the *exact* received asset.
  const a = assets.find(asset => asset && asset.role === 'print' &&
      asset.orderId === order.id && asset.validated === true && asset.printReady === true &&
      positive(asset.sizeBytes) && VALID_SHA.test(asset.hash || '') &&
      asset.hash === order.currentArtifactHash &&
      asset.widthCm === r.widthCm && asset.heightCm === r.heightCm);
  if (!a) return null;
  return {assetHash:a.hash, widthCm:r.widthCm,heightCm:r.heightCm,material:r.material,quantity:r.quantity,
    mode:'print_ready_customer', stillRequiresSupervisor:true};
}

function run(input = {}) {
  const order = input.order && typeof input.order === 'object' ? input.order : {};
  const messages = Array.isArray(input.messages) ? input.messages : [];
  const assets = Array.isArray(input.assets) ? input.assets : [];
  const rules = input.rules && typeof input.rules === 'object' ? input.rules : {};
  const out = {role:'whatsapp', status:'ok', findings:[], actions:[], needsOwner:[]};
  const orderId = order.id ?? null;
  const action = (type, payload) => out.actions.push({type, orderId, payload});
  const hold = reason => {out.status = 'hold'; out.needsOwner.push(reason); return out;};
  const byId = new Map();
  for (const m of messages) {
    if (!m || typeof m !== 'object' || !clean(m.id)) return hold('رسالة بلا هوية ثابتة؛ منع تكرار الأوردر');
    const id = String(m.id);
    const prior = byId.get(id);
    if (prior) {
      const identity = e => JSON.stringify([e.text || '',e.direction,e.orderId,e.shopCompleted===true,e.replyToMessageId]);
      if (identity(prior) !== identity(m)) return hold('بيانات متعارضة لنفس رسالة واتساب');
      continue;
    }
    byId.set(id, m);
  }
  const seen = new Set((Array.isArray(input.processedMessageIds) ? input.processedMessageIds : []).map(String));
  const inbound = [...byId.values()].filter(m => ['in', 'inbound', 'incoming'].includes(m.direction) && !seen.has(String(m.id)));
  out.findings.push({deduplicated:messages.length-byId.size,inbound:inbound.length});
  if (!inbound.length) return out;
  // Each invocation is for one explicitly scoped order, not a whole shop inbox.
  if (inbound.some(m => m.orderId != null && m.orderId !== orderId)) return hold('رسائل مرتبطة بأوردر آخر؛ يلزم الفصل');
  const contacts = new Set(inbound.map(m=>m.customerId).filter(Boolean));
  if (contacts.size > 1 || (order.customerId && [...contacts].some(id => id !== order.customerId)))
    return hold('رسائل من أكثر من عميل؛ لا تجمع الطلبات');
  const addressed = new Set([...byId.values()].filter(m => ['out','outbound','outgoing'].includes(m.direction) && m.replyToMessageId).map(m=>String(m.replyToMessageId)));
  const pending = inbound.filter(m => !addressed.has(String(m.id)));
  if (!pending.length) return out;
  const latest = pending.at(-1);
  const pendingIds = pending.map(m => String(m.id));
  const meta = {sourceMessageIds:pendingIds,proposalOnly:true};
  // 👍 means the exact message was completed only if shop source is confirmed.
  // A customer reaction or raw emoji is NOT completion, delivery or payment.
  const completed = m => m.shopCompleted === true && m.reactionBy !== 'customer';
  if (completed(latest) || (order.completedMessageId != null && String(order.completedMessageId) === String(latest.id))) {
    action('completed_noop', {...meta,reason:'رد المحل يؤكد تنفيذ الرسالة؛ لا تعيد الشغل',notDeliveryOrPayment:true});
    return out;
  }
  const active = pending.filter(m => !completed(m));
  meta.sourceMessageIds = active.map(m=>String(m.id));
  const text = active.map(m=>String(m.text || '')).join('\n');
  const s = normalize(text);
  // Negative quality instructions are not customer revisions/cancellations.
  const workflowText = s.replace(/(?:بدون|من غير|عدم|ممنوع|مش عايز|مش عاوز)\s+(?:اي\s+)?(?:تغيير|تعديل)\s+(?:ال)?ملامح/g, '');
  if (['cancelled','archived','delivered'].includes(normalize(order.status)))
    return hold('الأوردر منتهي أو ملغي؛ الرسالة الجديدة تحتاج أوردرًا منفصلًا أو مراجعة');
  if (has(workflowText,/الغاء|الغيه|الغي|وقف الطلب|مش عاوز|مش عايز|متطبعش|متبعتش/)) {
    action('intake_review',{...meta,reason:'إلغاء/إيقاف محتمل؛ أوقف تجهيز النسخة ولا تغيّر الحالة بنفسك'});
    return hold('إلغاء أو إيقاف محتمل؛ المالك يراجع');
  }
  if (has(workflowText,/تعديل|غير الاسم|بدل الاسم|عدل|تغيير|نسخة تانية|مش زي/)) {
    action('intake_review',{...meta,reason:'تعديل محتمل؛ لا تعتمد نسخة سابقة',invalidateApprovalProposal:true});
    return hold('مطلوب مراجعة التعديل وأحدث بروفة');
  }
  if (active.some(m=>m.type && !['text','image','document'].includes(m.type))) {
    action('intake_review',{...meta,reason:'مرفق/صوت غير مفهوم؛ لا تخمن'});
    return hold('مرفق أو رسالة صوتية غير مفهومة');
  }
  if (has(s,/شكوى|استرداد|تعويض|خصم|عربون|تحويل فلوس|دفعت|حوالة|بنك|ميعاد مضمون/)) {
    action('intake_review',{...meta,reason:'حسابات أو شكوى أو التزام يحتاج مراجعة'});
    return hold('معلومة مالية/شكوى/وعد يحتاج موافقة المالك');
  }
  const intent = order.intent || (has(s,/بكام|السعر|التكلفة|سعرها|كام جنيه|كام الفلوس/) ? 'price'
    : has(s,/جاهز|خلص|استلم|استلام|التسليم|فين الطلب|وصل لفين/) && /[؟?]|لسه|امتى|متى|فين/.test(s) ? 'status' : null);
  if (intent === 'price') {
    const q = verifiedQuote(order,rules,input.now);
    if (!q) {
      action('draft_reply',{...meta,text:'ممكن نأكد المقاس والعدد والخامة عشان نحسبه بالضبط؟',verified:false});
      return hold('السعر أو وحدته أو خياراته غير مؤكدة في الكتالوج المعتمد');
    }
    action('draft_reply',{...meta,...q,verified:true,requiresOwnerOrAuthorizedRuntime:true});
    return out;
  }
  if (intent === 'status') {
    // Only explicit fresh, identity-verified platform fact can underpin a draft.
    if (!orderId || order.customerVerified !== true || order.statusVerified !== true ||
        order.statusSource !== 'TrendOS' || !clean(order.statusLabel)) {
      action('order_status_review',{...meta,reason:'تحقق من الأوردر الصحيح على المنصة قبل أي رد'});
      return hold('حالة الأوردر غير مثبتة أو هوية العميل تحتاج مراجعة');
    }
    action('draft_reply',{...meta,text:`حالة الأوردر على المنصة: ${clean(order.statusLabel)}.`,verified:true,requiresOwnerOrAuthorizedRuntime:true});
    return out;
  }
  if (has(s,/^\s*(تمام|موافق|اعتمد|ماشي|اوكي|👍|حاضر)[!.\s]*$/)) {
    action('intake_review',{...meta,reason:'موافقة/إقرار محتمل؛ اربطه بآخر بروفة ذات بصمة محددة قبل READY'});
    return hold('لا اعتماد من كلمة مجردة دون ربط النسخة والمستلم');
  }
  const classification = classify(text,order.category);
  out.findings.push(classification);
  if (!classification.category || classification.ambiguous) {
    action('intake_review',{...meta,reason:'المنتج أو القسم غير واضح؛ راجع الرسالة'});
    return hold('تصنيف الطلب يحتاج توضيح');
  }
  const fly = classification.category === 'print' && verifiedFly(order,assets,rules);
  if (fly) {
    action('print_intake_review',{...meta,...fly,category:'print'});
    return out;
  }
  const req = order.requirements || {};
  // Laser and print designs are delegated to ordinary ChatGPT only. No rendering
  // here. Only pass asset IDs explicitly tagged original or reference.
  const designText = has(s,/تصميم|صمم|اعملي|اعملها|اعمل|استخرج|خلفية|ملامح/);
  if ((order.intent === 'design' || designText) && orderId &&
      positive(req.widthCm) && positive(req.heightCm) && req.explicit === true) {
    const relevant = assets.filter(a=>a && a.orderId===order.id);
    if (relevant.some(a=>!['original','reference','print'].includes(a.role))) {
      action('intake_review',{...meta,reason:'لا تخلط صور المرجع مع الأصل'});
      return hold('دور المرفق غير معروف');
    }
    if (!relevant.some(a=>a.role==='original') && order.noPhotoRequired !== true) {
      action('intake_review',{...meta,reason:'الصورة الأصلية غير مؤكدة'});
      return hold('الصورة الأصلية أو تأكيد عدم الحاجة إليها مطلوب');
    }
    action('design_brief',{...meta,category:classification.category,dimensions:{widthCm:req.widthCm,heightCm:req.heightCm},
      notes:text,originalIds:relevant.filter(a=>a.role==='original').map(a=>a.id),referenceIds:relevant.filter(a=>a.role==='reference').map(a=>a.id),
      destination:'ordinary_chatgpt',identityPreservation:true});
    return out;
  }
  action('intake_review',{...meta,category:classification.category,reason:'تأكد من المقاس والعدد والخامة والأصل قبل التصميم أو التجهيز'});
  return hold('بيانات الطلب أو ملف الطباعة لم تكتمل');
}

module.exports = {run, normalize, classify, verifiedQuote, verifiedFly};
