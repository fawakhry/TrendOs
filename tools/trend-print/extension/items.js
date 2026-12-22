function classify(text){
 const s=text.replace(/[٠-٩]/g,x=>'٠١٢٣٤٥٦٧٨٩'.indexOf(x))
 const types=[
 ['تابلوه',/تابلو|طابلو/],['بصمة',/بصم[هة]/],['جرنان',/جرنان|جورنال|جريدة/],
 ['مج',/(^|\s)(ال)?مج(?:ات)?(\s|$)/],['صور',/فوتو|صور شخصي/],['استيكر',/ستيكر/],
 ['شهادة',/شهاد[ةه]/],['كارت',/كارت|كروت/]
 ].filter(([,re])=>re.test(s)).map(([name])=>name)
 const dims=[...new Set(Array.from(s.matchAll(/(\d{1,3})\s*(?:[×xX*]|في|ف)\s*(\d{1,3})/g),m=>m[1]+'x'+m[2]))]
 if(/تم حذف هذه الرسالة|هذه الرسالة محذوفة/.test(s))return 'محذوفة'
 if(/ليزر|حفر|تطريز|مكبس/.test(s))return 'مراجعة القسم'
 if(/[؟?]|ينفع|بكام|عندك|هينفع/.test(s))return 'استفسار محتمل'
 if(types.length>1||dims.length>1)return 'راجع تقسيم الرسالة'
 if(types.length===1)return types[0]+' • '+(dims[0]||'المقاس ناقص')
 return 'مراجعة • صورة أو تعليمات إضافية'
}
function pieces(rows){
 return rows.flatMap((r,index)=>{
 const hint=classify(r.text)
 if(hint==='محذوفة')return []
 const part={review:r.review===true,stamp:r.stamp,index,hint,images:[],text:''}
 return [...(r.text||r.missing?[{...part,text:r.text,missing:r.missing}]:[]),
 ...r.images.map(image=>({...part,images:[image],hint:'صورة • حدّد دورها'}))]
 })
}
function itemKey(order,num){
 if(!/^\d{1,12}(-\d+)?$/.test(order)||!Number.isSafeInteger(num)||num<1)throw Error('invalid item')
 return order+'-P'+String(num).padStart(2,'0')
}
