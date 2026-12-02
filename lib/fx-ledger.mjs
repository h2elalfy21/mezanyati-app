// Keep precision loss out of the persisted monetary values; PostgreSQL receives decimal strings.
export function parseLedgerAmount(value,{signed=false}={}) {
 const raw=String(value??'').trim().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x660))
  .replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-0x6f0)).replace('٫','.').replace('−','-');
 if(!(signed?/^-?\d{1,12}(\.\d{1,2})?$/:/^\d{1,12}(\.\d{1,2})?$/).test(raw))return null;
 const [whole,fraction='']=raw.split('.');
 const integer=whole.replace(/^(-?)0+(?=\d)/,'$1');
 const canonical=integer+'.'+fraction.padEnd(2,'0');
 if(Number(canonical)===0)return signed?'0.00':null;
 return canonical;
}
export function sameLedgerEntry(saved,expected) {
 if(!saved)return false;
 return Object.entries(expected).every(([key,value])=>['source_amount','destination_amount','balance'].includes(key)
  ?parseLedgerAmount(saved[key],{signed:true})===parseLedgerAmount(value,{signed:true})
  :saved[key]===value);
}
export function filterFxHistory(rows,{account='',currency='',date='',kind='',category=''}={}) {
 if(kind||category)return [];
 // When both account and currency are selected, match them on the same transfer leg.
 return rows.filter(x=>(!date||x.occurred_on===date)&&(
  ((!account||x.source_account_id===account)&&(!currency||x.source_currency===currency))||
  ((!account||x.destination_account_id===account)&&(!currency||x.destination_currency===currency))
 ));
}
export function missingLedgerSchema(error) {
 return ['PGRST202','PGRST205','42P01','42883'].includes(error?.code);
}
