import {currencyCodes,monthBounds,rowKind} from '../lib/transactions.mjs';
import {entryDetails} from './family/categories.mjs';

export const prompts=Object.freeze([
 ['rank','أكتر بند بصرف عليه؟'],['pace','هل صرفي عالي؟'],
 ['save','أوفّر إزاي؟'],['compare','قارن سعر الوحدة']
]);
const normal=s=>String(s??'').normalize('NFKC').toLowerCase()
 .replace(/[\u064b-\u065f\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').trim();
const ascii=s=>String(s).replace(/[٠-٩۰-۹]/g,n=>String(n.charCodeAt(0)%16)).replace(/٫/g,'.');
const number=new Intl.NumberFormat('ar-EG',{maximumFractionDigits:2});
const unitNumber=new Intl.NumberFormat('ar-EG',{maximumFractionDigits:6});
const percent=new Intl.NumberFormat('ar-EG',{style:'percent',maximumFractionDigits:1});
const format=(minor,c)=>number.format(minor/100)+' '+c;
const clean=s=>String(s??'').replace(/[\p{C}]/gu,' ').trim().slice(0,70);
const posted=new Set(['received','posted','confirmed','settled']);
const internal=new Set(['تحويل','تحويل داخلي','سداد كريدت كارد','سداد بطاقة','transfer','internal transfer','internal_transfer','credit card payment','fx']);
const alternative=[
 [/طعام|اكل|مطاعم|دليفري|توصيل/,'لو فيه طلبات بتتكرر، جرّب استلام طلب واحد بدل الدليفري، أو وجبة في البيت. قارن الإجمالي بعد رسوم التوصيل.'],
 [/بقاله|سوق|سوبر ماركت/,'قارن ماركة المحل بنفس المواصفات بسعر الكيلو أو اللتر. اشترِ حجم أكبر بس لو هتستخدمه قبل ما يبوظ.'],
 [/مواصلات|نقل|سفر/,'جرّب تجميع مشوارين في مشوار واحد، وقارن البدائل بتكلفة المشوار الكاملة والوقت.'],
 [/فواتير|خدمات|اشتراك/,'ابدأ بإضافة أو اشتراك مش بتستخدمه. قارن التكلفة الشهرية بعد الرسوم وفترة العرض.'],
 [/تعليم|دروس/,'قارن تكلفة نفس عدد الحصص. اسأل عن مجموعة صغيرة لو بتحقق نفس الهدف.'],
 [/تسوق|ملابس|عنايه|البيت/,'قارن نفس المقاس والمواصفات مع ماركة المحل أو بديل تاني، بعد الشحن وبنفس شروط الاستبدال.']
];
export function coachRows(rows,{scope,userId,currency,month,today,spaceId}){
 if(!userId||!currencyCodes.includes(currency)||!month||!today||(scope==='family'&&!spaceId))return [];
 const {start,last}=monthBounds(month);
 const out=[];
 for(const r of rows){
  if(r.currency!==currency||typeof r.occurred_on!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.occurred_on)||r.occurred_on<start||r.occurred_on>last||r.occurred_on>today)continue;
  if(r.transfer_recorded||r.fx_transfer_id)continue;
  let kind,category;
  if(scope==='personal'){
   if(r.user_id!==userId||internal.has(normal(r.category)))continue;
   kind=rowKind(r);category=r.category;
  }else if(scope==='family'){
   if(r.space_id!==spaceId)continue;
   kind=r.kind==='allowance'?'income':r.kind;
   category=entryDetails(r).label;
  }else continue;
  if(kind!=='expense'&&kind!=='income')continue;
  if(r.status!=null&&!posted.has(r.status))continue;
  const cents=Math.round(Number(r.amount)*100);
  if(!Number.isSafeInteger(cents)||cents<=0)continue;
  out.push({kind,cents,category:clean(category)||'بدون تصنيف',delivery:kind==='expense'&&r.purchase_channel==='delivery'});
 }
 return out;
}
export function ranked(rows){
 const groups=new Map();
 let expense=0,income=0;
 for(const r of rows){
  if(r.kind==='income'){income+=r.cents;continue}
  expense+=r.cents;
  const group=groups.get(r.category)??{label:r.category,cents:0,count:0,delivery:0};
  group.cents+=r.cents;group.count++;group.delivery+=Number(r.delivery);
  groups.set(r.category,group);
 }
 return {expense,income,groups:[...groups.values()].sort((a,b)=>b.cents-a.cents||a.label.localeCompare(b.label,'ar'))};
}
const compareInstructions='لنفس المنتج والجودة، اكتب السعرين الإجماليين بعد الرسوم بنفس العملة. مثال لو الاتنين عبوتين من نفس الأرز: «قارن 40 / 500 جم و 75 / 1 كجم». المثال للتوضيح، مش سعر سوق.';
const qty=/^(?:قارن|مقارنه|سعر الوحده)\s+(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*(جم|غرام|جرام|كجم|كيلو|كغ|مل|مللي|لتر|قطعه|حبه|g|kg|ml|l)\s+(?:و\s*|(?:مقابل|مع)\s+)(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*(جم|غرام|جرام|كجم|كيلو|كغ|مل|مللي|لتر|قطعه|حبه|g|kg|ml|l)$/i;
const units=Object.freeze({
 جم:['كيلو',.001],غرام:['كيلو',.001],جرام:['كيلو',.001],كجم:['كيلو',1],كيلو:['كيلو',1],كغ:['كيلو',1],
 مل:['لتر',.001],مللي:['لتر',.001],لتر:['لتر',1],قطعه:['قطعة',1],حبه:['قطعة',1],g:['كيلو',.001],kg:['كيلو',1],ml:['لتر',.001],l:['لتر',1]
});
function unitReply(question,currency){
 const m=qty.exec(ascii(normal(question)));
 if(!m)return [compareInstructions];
 const [,p1,n1,u1,p2,n2,u2]=m, a=units[u1],b=units[u2];
 if(a[0]!==b[0])return ['مينفعش أقارن وزن بحجم أو بعدد قطع. اكتب نفس نوع الوحدة للاتنين.'];
 if(![p1,n1,p2,n2].every(n=>Number(n)>0&&Number(n)<=1e9))return ['السعر والكمية لازم يكونوا أرقام أكبر من صفر وفي نطاق منطقي.'];
 if(a[0]==='قطعة'&&(!Number.isInteger(Number(n1))||!Number.isInteger(Number(n2))))return ['اكتب عدد القطع كعدد صحيح.'];
 const first=Number(p1)/(Number(n1)*a[1]),second=Number(p2)/(Number(n2)*b[1]);
 if(!Number.isFinite(first)||!Number.isFinite(second))return [compareInstructions];
 const basis='بالأرقام اللي كتبتها، على افتراض نفس المنتج والجودة وكل الرسوم محسوبة:';
 const line='الأول: '+unitNumber.format(first)+' '+currency+' لكل '+a[0]+'، والتاني: '+unitNumber.format(second)+' '+currency+' لكل '+a[0]+'.';
 const diff=Math.abs(first-second);
 if(diff<.000001)return [basis,line,'الاتنين تقريبًا نفس سعر الوحدة.'];
 return [basis,line,(first<second?'الأول':'التاني')+' أوفر بالوحدة بحوالي '+percent.format(diff/Math.max(first,second))+'. اختار كمية هتستخدمها.'];
}
export function coachLimit(question){
 const val=/^(?:حد الصرف|سقف الصرف|الميزانيه)\s+(\d+(?:\.\d{1,2})?)$/.exec(ascii(normal(question)));
 if(!val||Number(val[1])<=0||Number(val[1])>1e9)return null;
 return Math.round(Number(val[1])*100);
}
// Dashboard and coach share the same cash-ledger figures, in minor units.
export function personalFundingSnapshot(funding){
 if(!funding)return null;
 const amounts=['base_balance','inflows','outflows','ending_balance'].map(key=>{
  const value=funding[key];
  return typeof value==='number'||(typeof value==='string'&&value.trim())?Math.round(Number(value)*100):NaN;
 });
 if(!amounts.every(Number.isSafeInteger)||amounts[2]<0)return null;
 const [opening,income,expense,closing]=amounts;
 // Ending plus non-transfer outflows is opening + received income + net FX + reconciliation.
 const available=closing+expense;
 if(!Number.isSafeInteger(available))return null;
 return {opening,income,expense,closing,available,share:available>0?expense/available:null};
}
export function coachAlert(rows,currency,limit,periodBalance,scope){
 if(!currencyCodes.includes(currency))return null;
 const {expense,income}=(limit?null:periodBalance)??ranked(rows),target=limit??periodBalance?.available??(scope==='personal'?null:income);
 if(!(target>0)||!expense||expense/target<.8)return null;
 const basis=limit?'حد الصرف المؤقت':periodBalance?'الرصيد المتاح':'المدخول المسجّل';
 if(expense>target)return 'تنبيه: الصرف المسجّل أعلى من '+basis+' بـ '+format(expense-target,currency)+'.';
 return 'تنبيه: الصرف المسجّل استخدم '+percent.format(expense/target)+' من '+basis+'.';
}
export function answerCoach(question,rows,{currency,scope,intent,limit,familyBalance,personalBalance}){
 if(!currencyCodes.includes(currency))return ['اختار العملة اللي هتراجعها الأول.'];
 const q=normal(question);
 const money=v=>format(v,currency), {groups,expense,income}=ranked(rows);
 const kind=intent??(/قارن|مقارنه|سعر الوحده/.test(q)?'compare'
  :/اوفر|توفير|بديل|ارخص|اقلل|وفر/.test(q)?'save'
  :/عال|كتير|اسرف|زياده|سقف|حد الصرف|معدل|الميزانيه|فاضل|بصرف بسرعه/.test(q)?'pace'
  :/اكتر|اكثر|اعلي|اغلي|فين|بنود|مصروف|صرف/.test(q)?'rank':'unknown');
 if(kind==='compare')return unitReply(question,currency);
 if(kind==='unknown')return ['أقدر أراجع أعلى بنود الصرف، أقارن الصرف بالمدخول المسجّل، أو أقترح طريقة للتوفير. جرّب سؤال من الاختيارات تحت.'];
 if(kind==='pace'&&limit){
  return ['الصرف المسجّل: '+money(expense)+'. حد الصرف المؤقت: '+money(limit)+'.',
   expense>limit?'عدّيت الحد بـ '+money(expense-limit)+'.':expense===limit?'وصلت للحد بالضبط.':'فاضل '+money(limit-expense)+' من الحد.',
   expense===0?'مفيش مصاريف مسجّلة في الفترة دي.':'المقارنة بتعتمد على الحركات المسجّلة بس.'];
 }
 if(kind==='pace'&&/^(حد الصرف|سقف الصرف|الميزانيه)(\s+\d.*)?$/.test(ascii(q)))return ['لو عايز أقارن المصاريف بحد تختاره للشهر ده، اكتب مثلًا «حد الصرف 500» بالعملة المعروضة. مش هيتحفظ في الحساب.'];
 if(kind==='pace'&&scope==='personal'){
  if(!personalBalance)return ['الرصيد المتاح للفترة مش ظاهر بالعملة دي. مش هحسب نسبة الصرف من الدخل لوحده.'];
  const {opening,income,expense,closing,available,share}=personalBalance;
  return ['رصيد أول الفترة: '+money(opening)+'، والدخل اللي وصل: '+money(income)+'.',
   'خرج من الحسابات '+money(expense)+(share===null?'.':' من '+money(available)+' متاح ('+percent.format(share)+').'),
   'الرصيد المتبقي حسب السجل: '+money(closing)+'.'];
 }
 if(kind==='pace'&&scope==='family'&&familyBalance){
  const {opening,allowance,expense,closing}=familyBalance;
  return ['رصيد أول الشهر: '+money(opening)+'.',
   'المدخول الجديد: '+money(allowance)+'، والمصروف المسجّل: '+money(expense)+'.',
   'الرصيد المتبقي حسب السجل: '+money(closing)+'.'];
 }
 if(!rows.length)return ['مفيش دخل أو مصاريف مسجّلة لحد النهارده في الشهر ده بالعملة المختارة. مش هخمّن أرقام.'];
 if(kind==='rank'){
  if(!expense)return ['مفيش مصاريف مسجّلة في الفترة دي.'];
  return ['أعلى بنود الصرف المسجّلة · الإجمالي '+money(expense)+':',...groups.slice(0,3).map(g=>g.label+': '+money(g.cents)+' ('+percent.format(g.cents/expense)+').')];
 }
 if(kind==='pace'){
  const basis='الصرف المسجّل: '+money(expense)+'.';
  if(!income)return [basis,'مفيش مدخول مسجّل بنفس العملة للفترة دي؛ مقدرش أحكم إن الصرف عالي أو أطلع الباقي.'];
  const name=scope==='family'?'المصروف اللي وصلك':'الدخل المسجّل';
  return [basis,name+': '+money(income)+'.',
   expense>income?'الصرف أعلى من '+name+' بـ '+money(expense-income)+'.':
    expense===income?'الصرف وصل لكل '+name+'.':
    'الصرف استخدم '+percent.format(expense/income)+' من '+name+'؛ الفرق '+money(income-expense)+'.',
   'الفرق ده من حركات الشهر، مش رصيد الحساب. ما حسبناش مصاريف لسه ما اتسجّلتش.'];
 }
 const requested=groups.find(g=>normal(g.label).length>=3&&q.includes(normal(g.label)));
 const target=requested??groups.find(g=>alternative.some(([match])=>match.test(normal(g.label))));
 if(!target)return ['مفيش بند مرن واضح من البيانات دي. صنّف مصاريف زي الأكل والبقالة أو المواصلات عشان أقترح خطوة على بند فعلي.'];
 const tip=alternative.find(([match])=>match.test(normal(target.label)))?.[1]??'قارن نفس المواصفات والكمية والسعر بعد الرسوم، وسيب الضروريات على حالها.';
 const result=[target.label+': '+money(target.cents)+' في '+number.format(target.count)+' حركة مسجّلة.',tip];
 if(target.delivery)result.push('في البند ده '+number.format(target.delivery)+' من الطلبات متسجّلة كتوصيل.');
 if(alternative.some(([match])=>match.test(normal(target.label))))result.push('لو قدرت تقلّل البند ده ١٠٪، هيوفر حوالي '+money(Math.round(target.cents/10))+'. ده مثال للتخطيط، مش وفر مضمون.');
 return result;
}
