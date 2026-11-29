import {readReceiptDetails} from './receipt-details.mjs';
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
 ['تسوق',/\b(?:supermarket|hypermarket|department store|perfumes?|fragrances?|fashion|apparel)\b|سوبر\s*ماركت|هايبر\s*ماركت|ملابس|عطور/],
 ['سفر',/\b(?:hotel|flight ticket|boarding pass|airfare)\b|فندق|حجز طيران|تذكرة طيران/],
 ['فواتير',/\b(?:electricity bill|water bill|internet bill)\b|فاتورة (?:الكهرباء|المياه|الانترنت)/],
];
const currencyPatterns={
 AED:/\baed\b|د\s*\.?\s*ا(?:\.|(?=\s|$))|درهم(?: اماراتي)?/,
 EGP:/\begp\b|\bl\.?\s*e\b|e£|ج\s*\.\s*م\.?|جنيه(?: مصري)?/,
 SAR:/\bsar\b|ر\s*\.\s*س\.?|ريال(?: سعودي)?/,
 USD:/\busd\b|\bus\$|دولار(?: امريكي)?/,
};
const currenciesIn=s=>Object.entries(currencyPatterns).filter(([,re])=>re.test(s)).map(([x])=>x);
const negativeTotal=/\b(?:sub\s*total|tax total|vat total|total tax|total vat|discount total|total discount|saving|change due)\b|اجمالي\s*(?:الضريبه|الضريبة|الخصم|القطع)|قبل الضريب|المجموع الفرعي/;
const totalRules=[
 [3,/\b(?:grand\s*total|final total|total payable|net total|invoice total|total inclusive)\b|(?:ال)?اجمالي\s*(?:النهائي|الكلي|المستحق|شامل|بعد الضريب)|المجموع الكلي/],
 [2,/\b(?:total paid|amount paid|total due|amount due|amount payable)\b|المبلغ\s*(?:المدفوع|المستحق)|صافي\s*الفاتور/],
 [1,/\btotal\b|(?:ال)?اجمالي|(?:^|\s)المجموع(?:\s|$)/],
];
function numericValue(raw){
 const p=raw.replace(/\s/g,'');
 if(/^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(p))return Number(p.replace(/,/g,''));
 if(/^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(p))return Number(p.replace(/\./g,'').replace(',','.'));
 if(/^\d+,\d{1,2}$/.test(p))return Number(p.replace(',','.'));
 return /^\d+(?:\.\d{1,2})?$/.test(p)?Number(p):NaN;
}
function amountOnLine(line,next=false){
 if(/[%٪]|\d\s*[/:\-]\s*\d/.test(line))return null;
 const parts=[...line.matchAll(/(?<![\d.,])\d+(?:[.,]\d+)*(?![\d.,])/g)];
 if(parts.length!==1)return null;
 const pos=parts[0].index,raw=parts[0][0],value=numericValue(raw);
 if(!Number.isFinite(value)||value<=0||value>=1e8)return null;
 if(next){
  let rem=line.slice(0,pos)+line.slice(pos+raw.length);
  for(const re of Object.values(currencyPatterns))rem=rem.replace(re,'');
  if(/[a-z\u0600-\u06ff0-9]/i.test(rem))return null;
  if(!currenciesIn(line).length&&!/[.,]/.test(raw))return null;
 }
 return {amount:value,codes:currenciesIn(line)};
}
function extractTotal(s){
 const lines=s.split(/\r?\n/).map(l=>l.trim()).filter(Boolean), found=[];
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  if(negativeTotal.test(line))continue;
  const rule=totalRules.find(([,pattern])=>pattern.test(line));
  if(!rule)continue;
  const same=amountOnLine(line);
  const row=lines[i+1];
  const candidate=same??(row&&!/\d/.test(line)&&!negativeTotal.test(row)?amountOnLine(row,true):null);
  if(candidate)found.push({...candidate,rank:rule[0],codes:[...new Set([...currenciesIn(line),...candidate.codes])]});
 }
 if(!found.length)return {amount:null,codes:[]};
 const top=found.filter(x=>x.rank===Math.max(...found.map(v=>v.rank)));
 const codes=[...new Set(top.flatMap(t=>t.codes))];
 return {amount:new Set(top.map(t=>t.amount)).size===1&&codes.length<=1?top[0].amount:null,codes};
}
function extractRemittance(s){
 if(!/\b(?:your transfer is on its way|partner bank|beneficiary|remittance)\b|الحوالة|تحويل دولي/.test(s))return null;
 const payer=s.match(/\b(?:we have received|you paid|amount sent|total charged)[ \t:]+(aed|egp|sar|usd)[ \t]+(\d+(?:[.,]\d+)*)\b/);
 const recipient=s.match(/\b(?:will receive|is transferring|beneficiary receives|received amount)[ \t:]+(aed|egp|sar|usd)[ \t]+(\d+(?:[.,]\d+)*)\b/);
 if(!recipient)return null;
 const received=numericValue(recipient[2]), paid=payer?numericValue(payer[2]):NaN;
 return Number.isFinite(received)&&received>0?{amount:Number.isFinite(paid)&&paid>0?paid:null,currency:payer?payer[1].toUpperCase():null,recipientAmount:received,recipientCurrency:recipient[1].toUpperCase()}:null;
}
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
 const remittance=extractRemittance(s);
 if(remittance)return {category:'تحويل',bank,last4,payment:payment??'transfer',...remittance};
 const total=extractTotal(s),codes=total.codes.length?total.codes:currenciesIn(s);
 return {category,bank,last4,payment,amount:total.amount,currency:codes.length===1?codes[0]:null,details:readReceiptDetails(text,total.amount)};
}
