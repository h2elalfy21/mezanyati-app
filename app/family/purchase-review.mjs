import {entryDetails,legacyCategory} from './categories.mjs';
import {minor} from './report.mjs';

export const paymentNames=Object.freeze({cash:'كاش',card:'بطاقة',wallet:'محفظة إلكترونية',bank:'تحويل بنكي',other:'أخرى'});
export const channelNames=Object.freeze({store:'من المحل',delivery:'توصيل',online:'أونلاين',other:'أخرى'});
export const purchaseColumns='purchase_merchant,purchase_payment,purchase_channel';

export const categoryTips=Object.freeze({
 food:'لو الطلب دليفري، قارن السعر النهائي بعد رسوم التوصيل مع الاستلام من المحل أو وجبة في البيت.',
 groceries:'قارن سعر الكيلو أو اللتر لنفس الجودة، واشترِ الكمية اللي هتستخدمها قبل ما تبوظ.',
 health:'لو الدواء بوصفة، اسأل الصيدلي أو الطبيب عن بديل مناسب قبل تغيير الدواء. قارن تكلفة نفس المنتج والجرعة فقط.',
 transport:'لو المشوار بيتكرر، قارن تكلفة المشوار والوقت مع المواصلات المتاحة أو جمّع أكتر من مشوار.',
 home:'لو المشتريات للبيت، قارن نفس المقاس والضمان وتكلفة التوصيل والتركيب قبل الشراء.',
 bills:'راجع رسوم ثابتة أو إضافات مش بتستخدمها، وقارن الإجمالي الشهري مش أول شهر بس.',
 education:'قارن تكلفة الحصة وعدد الحصص، واسأل عن مجموعة صغيرة لو هتدي نفس الفايدة.',
 personal:'قارن سعر نفس الكمية، واتأكد إن العرض مش بيخلّيك تشتري زيادة عن استخدامك.',
 clothing:'قارن نفس الخامة والمقاس، وشوف سياسة الاستبدال والسعر بعد الشحن.',
});

const methods=Object.freeze({
 cash:'قارن إجمالي الدفع بالكاش مع سعر نفس الحاجة بطرق الدفع التانية، لو فيه خصم أو رسوم معلنة.',
 card:'لو فيه رسوم دفع أو تقسيط، احسب الإجمالي كله قبل ما تقارن.',
 wallet:'اتأكد من صافي الخصم وأي رسوم للمحفظة، من غير تسجيل رقمها.',
 bank:'لو فيه مصاريف تحويل، ضيفها للتكلفة النهائية قبل المقارنة.',
});
const normalized=value=>String(value??'').normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
const words=value=>Array.from(normalized(value).matchAll(/[\p{L}\d]+/gu),m=>m[0]).length;
const plainText=value=>String(value??'').replace(/[\r\n]+/g,' ').trim();
export function purchaseMetadata(form){
 const merchant=plainText(form.get('purchase_merchant'));
 const payment=String(form.get('purchase_payment')??'');
 const channel=String(form.get('purchase_channel')??'');
 if(merchant.length>100)throw Error('Merchant too long');
 return {purchase_merchant:merchant||null,purchase_payment:Object.hasOwn(paymentNames,payment)?payment:null,purchase_channel:Object.hasOwn(channelNames,channel)?channel:null};
}

export function reviewPurchase(row,rows){
 const {category,note}=entryDetails(row);
 const value=minor(row.amount),name=normalized(note);
 const history=rows.filter(r=>r.id!==row.id&&r.kind==='expense'&&!r.transfer_recorded&&r.currency===row.currency&&r.occurred_on<row.occurred_on&&minor(r.amount)>0);
 const comparable=(category===legacyCategory||words(note)<2)?[]:history.filter(r=>{
  const d=entryDetails(r);
  return d.category===category&&normalized(d.note)===name;
 });
 const historical=comparable.reduce((best,r)=>!best||minor(r.amount)<minor(best.amount)?r:best,null);
 const option=historical&&minor(historical.amount)<value?{amount:minor(historical.amount),date:historical.occurred_on,merchant:historical.purchase_merchant||null,difference:value-minor(historical.amount)}:null;
 const categoryTip=Object.hasOwn(categoryTips,category)?categoryTips[category]:'قارن نفس المواصفات والكمية والسعر بعد الرسوم قبل الشراء.';
 const methodTip=row.purchase_channel==='delivery'&&category!=='food'
  ?'لو نفس المنتج متاح للاستلام، قارن الإجمالي بعد خصم رسوم التوصيل.'
  :Object.hasOwn(methods,row.purchase_payment)?methods[row.purchase_payment]:null;
 return {option,categoryTip,methodTip};
}

export function reviewRequest(row){
 const d=entryDetails(row);
 const text=val=>plainText(val).replace(/(?:[0-9٠-٩۰-۹][ -]?){8,}/g,'[رقم مخفي] ').trim().slice(0,275);
 return ['راجع المشتريات دي في ميزانيتي واقترح بديل أوفر لو مناسب. فرّق بين السعر اللي دفعناه والسعر المتحقق منه للبديل.',
  'البيان: '+text(d.note),
  'البند: '+d.label,
  'القيمة: '+Number(row.amount).toFixed(2)+' '+row.currency,
  ...(row.purchase_merchant?['المحل: '+text(row.purchase_merchant)]:[]),
  ...(Object.hasOwn(paymentNames,row.purchase_payment)?['الدفع: '+paymentNames[row.purchase_payment]]:[]),
  ...(Object.hasOwn(channelNames,row.purchase_channel)?['طريقة الشراء: '+channelNames[row.purchase_channel]]:[])
 ].join('\n');
}
