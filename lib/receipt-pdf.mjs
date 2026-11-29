import {readReceiptDetails} from './receipt-details.mjs';
import {inferReceipt} from './receipt-inference.mjs';
export function pdfTextRows(items){
 const rows=[];
 for(const item of items.filter(i=>i.str?.trim()&&i.transform).sort((a,b)=>b.transform[5]-a.transform[5])){
  const [x,y]=item.transform.slice(4);
  let row=rows.findLast(r=>Math.abs(r.y-y)<=1.5);
  if(!row){row={y,items:[]};rows.push(row)}
  row.items.push({x,text:item.str.trim()});
 }
 return rows.map(r=>r.items.sort((a,b)=>a.x-b.x).map(i=>i.text).join(' ')).join('\n');
}
export function inferPdfReceipt(pages){
 if(pages.length===1)return inferReceipt(pages[0]);
 const full=inferReceipt(pages.join('\n'));
 const clear={...full,amount:null,details:readReceiptDetails([...new Set(pages)].join('\n'))};
 const results=pages.map(page=>({
  result:inferReceipt(page),
  invoice:page.match(/\binvoice\s+(?:nr|no\.?|number)\s*[:#]?\s+([a-z0-9-]{4,})\b/i)?.[1],
  order:page.match(/\b(?:source document|order\s+(?:nr|no\.?|number|id))\s*[:#]?\s+([a-z0-9-]{5,})\b/i)?.[1],
  adjustment:/\b(?:credit note|refund receipt)\b/i.test(page),
 }));
 if(!results.length||!results.every(x=>x.invoice&&!x.adjustment&&x.result.amount!=null&&x.result.currency)||new Set(results.map(x=>x.result.currency)).size!==1)return clear;
 const totals=new Map();
 const invoicePages=new Map();
 for(const [i,{invoice,result}] of results.entries()){
  if(totals.has(invoice)&&totals.get(invoice)!==result.amount)return clear;
  totals.set(invoice,result.amount);
  if(!invoicePages.has(invoice))invoicePages.set(invoice,pages[i]);
 }
 if(totals.size>1&&(!results[0].order||!results.every(x=>x.order===results[0].order)))return clear;
 const amount=[...totals.values()].reduce((s,a)=>s+Math.round(a*100),0)/100;
 return {...full,amount,currency:results[0].result.currency,invoiceCount:totals.size,details:readReceiptDetails([...invoicePages.values()].join('\n'),amount)};
}

