import {parseLedgerAmount} from './fx-ledger.mjs';

export const lineDefault=()=>({date:'',title:'',amount:'',direction:'expense',reviewed:false});
export const normalizeStatementDigits=value=>String(value??'').replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16)).replace(/٫/g,'.').replace(/٬/g,',').replace(/[−–]/g,'-');
const validISO=/^\d{4}-\d{2}-\d{2}$/;
export const isStatementDate=value=>{try{return validISO.test(value)&&new Date(value).toISOString().slice(0,10)===value;}catch{return false;}};
export const statementMoney=(value,signed=false)=>{
 let s=normalizeStatementDigits(value).trim();
 if(/^-?\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s))s=s.replace(/,/g,'');
 return parseLedgerAmount(s,{signed});
};
export const bankTitle=value=>String(value??'').normalize('NFKC')
 .replace(/(?:[0-9٠-٩۰-۹][\s.-]?){6,}/g,'[•••] ').replace(/\b[A-Z]{2}\d{2}[A-Z0-9]{9,30}\b/g,'[•••]')
 .replace(/[\x00-\x1f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g,' ').replace(/\s+/g,' ').trim().slice(0,120);
const words=value=>new Set(bankTitle(value).toLowerCase().normalize('NFKD').replace(/[\p{M}\p{P}\p{S}]+/gu,' ')
 .split(/\s+/).filter(x=>x.length>=3&&!/^(the|pos|card|debit|credit|purchase|عملية|مصروف|ايداع|إيداع|الشراء|شراء|bank|statement)$/.test(x)));
export function closeDescriptions(a,b){
 const aa=words(a),bb=words(b);if(!aa.size||!bb.size)return false;
 const overlap=[...aa].filter(x=>bb.has(x));
 return overlap.length===aa.size&&overlap.length===bb.size||overlap.length>=2&&overlap.length*2>=aa.size+bb.size-overlap.length;
}
export function parseStatementSuggestions(raw,max=60){
 const normalized=normalizeStatementDigits(raw);
 const result=[];
 for(const rawLine of normalized.split(/\r?\n/).slice(0,350)){
  const l=rawLine.replace(/[\x00-\x1f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g,' ').trim();
  // Do not mistake a second number (often a running balance) for a transaction.
  if(!l||/\b(opening balance|closing balance|available balance|ledger balance|total)\b|الرصيد|الإجمالي|الاجمالي/i.test(l))continue;
  const day=l.match(/^(\d{4})[-/](\d{2})[-/](\d{2})\s+(.+)$/);
  const dmy=l.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})\s+(.+)$/);
  const date=day?day.slice(1,4).join('-'):dmy&&Number(dmy[1])>12&&Number(dmy[2])<=12?[dmy[3],dmy[2].padStart(2,'0'),dmy[1].padStart(2,'0')].join('-'):'';
  if(!isStatementDate(date))continue;
  const body=(day??dmy)[4];
  const amounts=[...body.matchAll(/(?:^|\s)([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})(?=\s|$)/g)];
  if(amounts.length!==1)continue;
  const matched=amounts[0], token=matched[1], amount=statementMoney(token.replace(/^[+-]/,''));
  if(!amount)continue;
  const marker=body.match(/(?:^|\s)(DR|CR|Debit|Credit|خصم|مدين|دائن|إيداع|ايداع)\s*$/i)?.[1]?.toLowerCase();
  const sign=token.startsWith('-')?'expense':token.startsWith('+')?'income':null;
  const mark=marker?['dr','debit','خصم','مدين'].includes(marker)?'expense':'income':null;
  if((!sign&&!mark)||(sign&&mark&&sign!==mark))continue;
  const end=matched.index+matched[0].length;
  const trailing=body.slice(end).trim();
  // Currency is confirmed when the account is selected; cross-currency OCR rows
  // retain their detected code and cannot be compared against a different account.
  const currency=trailing.match(/^(AED|SAR|EGP|USD)(?:\s|$)/i)?.[1]?.toUpperCase()??null;
  if(trailing.replace(/^(AED|SAR|EGP|USD)(?:\s|$)/i,'').trim().replace(/^(DR|CR|Debit|Credit|خصم|مدين|دائن|إيداع|ايداع)$/i,'').trim())continue;
  const title=bankTitle(body.slice(0,matched.index));
  if(!title||!/\p{L}/u.test(title))continue;
  const neutral=/\b(internal (transfer|fx)|own accounts|currency exchange)\b|تحويل بين حساب|صرف عملة|تحويل عملة/i.test(title);
  result.push({date,title,amount,direction:neutral?'transfer':sign??mark,currency,reviewed:false,fromOcr:true});
  if(result.length>=max)break;
 }
 return result;
}
const directionOf=row=>row.kind||row.type;
export function nearbyStatementDays(date){
 if(!isStatementDate(date))return [];
 return [-86400000,0,86400000].map(n=>new Date(Date.parse(date)+n).toISOString().slice(0,10));
}
export function analyzeStatement(line,ledger){
 if(line.direction==='transfer')return {status:'neutral',candidates:[],exact:null};
 const amount=statementMoney(line.amount);
 const days=nearbyStatementDays(line.date);
 const candidates=ledger.filter(x=>x.account_id!==null&&x.occurred_on===line.date&&directionOf(x)===line.direction);
 const nearby=ledger.filter(x=>directionOf(x)===line.direction&&days.includes(x.occurred_on)&&
  (x.account_id===null||x.occurred_on!==line.date)&&(closeDescriptions(line.title,x.note)||statementMoney(x.amount)===amount));
 const described=candidates.filter(x=>closeDescriptions(line.title,x.note));
 const exact=described.filter(x=>statementMoney(x.amount)===amount);
 if(exact.length===1&&described.length===1)return {status:'matched',candidates,exact:exact[0]};
 if(described.length===1&&exact.length===0)return {status:'different',candidates,exact:described[0],nearby};
 return {status:nearby.length?'near':described.length>1?'ambiguous':'missing',candidates,exact:null,nearby};
}
export function markContestedMatches(results){
 const counts=new Map();
 for(const r of results)if(r.exact)counts.set(r.exact.id,(counts.get(r.exact.id)??0)+1);
 return results.map(r=>r.exact&&counts.get(r.exact.id)>1?{...r,status:'ambiguous',exact:null}:r);
}
