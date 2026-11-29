const mny=String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}`;
const lineItem=new RegExp(String.raw`^\d{1,3}\s+[A-Z0-9][A-Z0-9-]{4,}\s+(.+?)\s+(\d{1,5})\s+${mny}\s+\d+(?:\.\d+)?\s*%\s+${mny}\s+(${mny})(?:\s+(?:AED|EGP|SAR|USD))?$`,'i');
const amountOf=s=>Number(s.replaceAll(',',''));
const norm=s=>s.normalize('NFKC').replace(/[\u0660-\u0669\u06f0-\u06f9]/g,c=>String(c.charCodeAt(0)&15)).replace(/\u066b/g,'.').replace(/\u066c/g,',');
const short=s=>s.trim().slice(0,110);
const delivery=/^(?:delivery|shipping|courier)(?: fee| charge| cost)?$|^رسوم (?:التوصيل|الشحن)$/i;
function validIso(y,m,d){
 const s=y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0');
 const t=new Date(s+'T00:00:00Z');
 return !Number.isNaN(t.getTime())&&t.toISOString().slice(0,10)===s?s:null;
}
export function readReceiptDetails(text,reportedTotal=null){
 const lines=norm(String(text??'').slice(0,60000)).split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
 let merchant=null;
 const dates=new Set(), collected=[];
 let inTable=false;
 for(const line of [...new Set(lines)]){
  if(!merchant){
   const labelled=line.match(/^(?:merchant|seller|sold by|vendor|المتجر|البائع)\s*[:：]\s*(.{2,100})$/i);
   const noon=line.match(/\bNoon Minutes(?: L\.?\s*L\.?\s*C\.?)?/i);
   merchant=labelled?short(labelled[1]):noon?short(noon[0]):null;
  }
  const iso=line.match(/^(?:invoice date|receipt date|purchase date|transaction date|تاريخ الفاتورة|تاريخ العملية)\s*[:：]?\s*(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/i);
  if(iso){const date=validIso(iso[1],iso[2],iso[3]);if(date)dates.add(date)}
 }
 for(const line of lines){
  if(/\b(?:description|product)\b.*\b(?:qty|quantity)\b/i.test(line)){inTable=true;continue}
  if(/^\s*(?:sub\s*total|total|vat)\b/i.test(line)){inTable=false;continue}
  if(!inTable)continue;
  const found=line.match(lineItem);
  if(found&&collected.length<50){
   collected.push({name:short(found[1]),quantity:Number(found[2]),amount:amountOf(found[3]),delivery:delivery.test(found[1])});
  }
 }
 const sum=collected.reduce((s,x)=>s+Math.round(100*x.amount),0);
 const reconciled=reportedTotal!=null&&Math.round(reportedTotal*100)===sum;
 const items=reconciled?collected:[];
 const date=dates.size===1?[...dates][0]:null;
 return merchant||date||items.length?{merchant,date,items}:null;
}
export function receiptDraftNote(details,currency){
 if(!details)return '';
 const show=x=>x.name+' '+x.amount.toFixed(2)+(currency?' '+currency:'');
 return [details.merchant,...details.items.map(show)].filter(Boolean).join(' · ').slice(0,300);
}

