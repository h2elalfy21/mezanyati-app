const normalize=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\u064b-\u065f]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const cents=v=>Math.round(Number(v)*100);
const kind=x=>x.kind||x.type;
export function duplicateMatch(draft,rows,receiptDate){
 const n=normalize(draft.note),category=normalize(draft.category);
 const candidates=rows.filter(r=>kind(r)===kind(draft)&&r.currency===draft.currency&&cents(r.amount)===cents(draft.amount)
 &&(r.occurred_on===draft.occurred_on||r.occurred_on===receiptDate)
 &&(!r.account_id||r.account_id===draft.account_id));
 const exact=candidates.find(r=>r.occurred_on===draft.occurred_on&&r.account_id===draft.account_id
 &&normalize(r.category)===category&&normalize(r.note)===n);
 if(exact)return {match:exact,certainty:'exact'};
 const possible=candidates.find(r=>{const m=normalize(r.note);
   return !m||!n||m===n||(m.length>=4&&(' '+n+' ').includes(' '+m+' '))||(n.length>=4&&(' '+m+' ').includes(' '+n+' '));
 });
 return candidates.length?{match:possible??candidates[0],certainty:'possible'}:null;
}
export function transactionKey(draft){
 return JSON.stringify(['budget-entry-v1',draft.user_id,...[kind(draft),draft.account_id,draft.occurred_on,draft.currency,cents(draft.amount),normalize(draft.category),normalize(draft.note)]]);
}
async function sha(value){
 return [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',value))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
export async function protectedTransactionId(draft,receipt){
 const value=receipt?JSON.stringify(['budget-receipt-v1',draft.user_id,await sha(await receipt.arrayBuffer())]):transactionKey(draft);
 const hex=await sha(new TextEncoder().encode(value));
 return [hex.slice(0,8),hex.slice(8,12),'8'+hex.slice(13,16),'a'+hex.slice(17,20),hex.slice(20,32)].join('-');
}


