export const paymentMethods=Object.freeze({cash:'كاش',debit:'بطاقة خصم',credit:'بطاقة ائتمان',card:'بطاقة (النوع غير معروف)',wallet:'محفظة رقمية',transfer:'تحويل بنكي'});
export const isCash=name=>/كاش|نقد|\bcash\b/i.test(name??'');
export const isCredit=name=>/آفاق|افاق|aafaq|كريدت|ائتمان|\bcredit\b/i.test(name??'');
export function matchesPayment(name,method){
 if(method==='cash')return isCash(name);
 if(method==='credit')return isCredit(name);
 if(method==='debit'||method==='transfer')return !isCash(name)&&!isCredit(name);
 if(method==='card'||method==='wallet')return !isCash(name);
 return true;
}
const simplify=s=>s.toLowerCase().replace(/[\u064b-\u065f\u0670]/g,'').replace(/[آأإ]/g,'ا').replace(/[\u0660-\u0669\u06f0-\u06f9]/g,c=>String(c.charCodeAt(0)&15)).replace(/٫/g,'.').replace(/٬/g,',');
const categories=[
 ['مواصلات',/\b(?:fuel|diesel|petrol|taxi|careem|uber|parking|salik|metro|enoc|adnoc)\b|بنزين|ديزل|تاكسي|سيارة اجرة|مواقف|مترو|سالك/],
 ['طعام',/\b(?:restaurant|cafe|caf[eé]teria|bakery|pizza|burger|coffee|kitchen|meals|mcdonald)\b|مطعم|مطاعم|وجبة|مقهى|كافيه|مخبز|بيتزا|برجر/],
 ['تسوق',/\b(?:supermarket|hypermarket|department store|perfumes|fashion|apparel)\b|سوبر\s*ماركت|هايبر\s*ماركت|ملابس|عطور/],
 ['سفر',/\b(?:hotel|flight ticket|boarding pass|airfare)\b|فندق|حجز طيران|تذكرة طيران/],
 ['فواتير',/\b(?:electricity bill|water bill|internet bill)\b|فاتورة (?:الكهرباء|المياه|الانترنت)/],
];
export function inferReceipt(text){
 const s=simplify(String(text??'').slice(0,28000));
 const kinds=categories.filter(([,re])=>re.test(s));
 const category=kinds.length===1?kinds[0][0]:null;
 const banks=[['FAB',/\bfab\b|first abu dhabi bank|بنك ابوظبي الاول/],['DIB',/\bdib\b|dubai islamic bank|بنك دبي الاسلامي/],['آفاق',/\baafaq\b|افاق/]].filter(([,re])=>re.test(s));
 const bank=banks.length===1?banks[0][0]:null;
 const endings=new Set([...s.matchAll(/(?:\*{2,}|x{2,}|•{2,}|ending(?: in)?|المنتهية(?: ب)?)\s*(\d{4})(?!\d)/g)].map(m=>m[1]));
 const last4=endings.size===1?[...endings][0]:null;
 const signals=[
 ['cash',/\b(?:cash paid|paid cash|payment\s*(?:type|method)?\s*[:\-]?\s*cash|cash tender)\b|الدفع نقدا|مدفوع نقدا|طريقة الدفع.{0,7}نقد/],
 ['credit',/\b(?:credit card|paid by credit)\b|بطاقة ائتمان|بطاقة الائتمان/],
 ['debit',/\b(?:debit card|paid by debit)\b|بطاقة خصم|بطاقة الخصم/],
 ['wallet',/\b(?:apple pay|google pay|samsung pay)\b|محفظة رقمية/],
 ['transfer',/\b(?:paid by bank transfer|payment method:\s*bank transfer)\b|طريقة الدفع.{0,8}تحويل/],
 ].filter(([,re])=>re.test(s));
 const payment=signals.length===1?signals[0][0]:signals.length===0&&(last4||/\bvisa\b|\bmastercard\b/.test(s))?'card':null;
 const totals=[];
 for(const l of s.split(/\r?\n/)){
  if(!/\b(?:grand total|amount paid|total paid|amount due|total due|total)\b|اجمالي|المبلغ المدفوع/.test(l)||/\b(?:subtotal|sub total|tax total|vat total|total tax|total vat|discount|saving)\b|اجمالي (?:الضريبة|الخصم)|قبل الضريبة/.test(l))continue;
  const amounts=[...l.matchAll(/(?:^|[^\d])(\d{1,3}(?:,\d{3})+(?:\.\d{2})?|\d+\.\d{2})(?![\d.])/g)].map(m=>Number(m[1].replace(/,/g,'')));
  if(amounts.length===1&&amounts[0]>0&&amounts[0]<1e9)totals.push(amounts[0]);
 }
 const unique=new Set(totals), amount=unique.size===1?[...unique][0]:null;
 const codes=[...new Set((s.match(/\b(?:aed|egp|sar|usd)\b/g)??[]).map(c=>c.toUpperCase()))];
 return {category,bank,last4,payment,amount,currency:codes.length===1?codes[0]:null};
}
