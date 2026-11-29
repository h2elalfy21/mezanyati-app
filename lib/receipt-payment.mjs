export function choosePaymentAccount(draft,account){
 if(draft.currency===account.currency)return {...draft,account_id:account.id};
 return {...draft,currency:account.currency,account_id:account.id,
  amount:draft.invoice_currency===account.currency?draft.invoice_amount:''};
}
export function mergeInvoiceAmount(draft,suggestion,onlyEmpty){
 const valid=Number(suggestion.amount)>0&&Boolean(suggestion.currency);
 const invoice=valid?{invoice_amount:String(suggestion.amount),invoice_currency:suggestion.currency}:{};
 if(onlyEmpty&&draft.amount)return {...draft,...invoice};
 if(draft.account_id&&valid&&draft.currency!==suggestion.currency)return {...draft,...invoice};
 return {...draft,...invoice,amount:suggestion.amount!=null?String(suggestion.amount):draft.amount,currency:valid?suggestion.currency:draft.currency};
}
export function invoiceNote(draft,note){
 if(!draft.invoice_amount||!draft.invoice_currency||draft.invoice_currency===draft.currency)return note;
 const original='إجمالي الفاتورة: '+draft.invoice_amount+' '+draft.invoice_currency;
 return [original,note.trim()].filter(Boolean).join(' · ').slice(0,300);
}

