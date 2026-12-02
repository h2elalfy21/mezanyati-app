'use client';

import {useEffect,useRef,useState} from 'react';
import {supabase} from '../lib/supabase';
import {filterFxHistory,missingLedgerSchema,parseLedgerAmount,sameLedgerEntry} from '../lib/fx-ledger.mjs';

const money=(amount,currency)=>new Intl.NumberFormat('ar-AE',{style:'currency',currency,maximumFractionDigits:2}).format(Number(amount));
const emptyFx=(today)=>({source:'',destination:'',sent:'',received:'',date:today,note:''});
const emptyBalance=(today)=>({account:'',amount:'',date:today,basis:'current',confirmed:false});

function useLedgerSave(onSaved) {
 const pending=useRef(false), attempt=useRef(null);
 const [notice,setNotice]=useState(null),[saving,setSaving]=useState(false);
 async function save(table,row,onSuccess) {
  if(pending.current)return;
  const key=table+JSON.stringify(row);
  if(attempt.current?.key!==key)attempt.current={key,id:crypto.randomUUID()};
  const entry={id:attempt.current.id,...row};
  pending.current=true;setSaving(true);setNotice(null);
  try {
   let {error}=await supabase.from(table).insert(entry);
   if(error?.code==='23505'){
    const verified=await supabase.from(table).select(Object.keys(entry).join(',')).eq('id',entry.id).maybeSingle();
    if(!verified.error&&sameLedgerEntry(verified.data,entry))error=null;
   }
   if(error){setNotice({error:true,text:missingLedgerSchema(error)?'الميزة لسه غير مفعّلة في قاعدة بيانات ميزانيتي.':'الحركة ما اتحفظتش. راجع الحسابات والمبالغ وحاول تاني.'});return;}
   attempt.current=null;onSuccess();onSaved();
   setNotice({text:table==='budget_fx_transfers'?'اتسجّل التحويل مرة واحدة، واتحدّث رصيد الحسابين.':'اتحفظت مطابقة الرصيد. ما اتضافش دخل أو مصروف.'});
  } catch {
   setNotice({error:true,text:'الاتصال انقطع قبل تأكيد الحفظ. حاول تاني بنفس البيانات، ومش هتتسجّل مرتين.'});
  } finally {
   pending.current=false;setSaving(false);
  }
 }
 return {save,saving,notice};
}

function LedgerNotice({notice}) {
 return notice?<p role={notice.error?'alert':'status'} className={'notice'+(notice.error?' notice-error':'')}>{notice.text}</p>:null;
}
function AccountSelect({value,accounts,onChange}) {
 return <select required value={value} onChange={e=>onChange(e.target.value)}><option value="">اختار حساب</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</select>;
}
export function AccountLedgerActions({accounts,today,refresh,openHistory}) {
 const [fx,setFx]=useState(()=>emptyFx(today)),[match,setMatch]=useState(()=>emptyBalance(today));
 const transfer=useLedgerSave(refresh), reconciliation=useLedgerSave(refresh);
 const source=accounts.find(a=>a.id===fx.source);
 const destinations=source?accounts.filter(a=>a.currency!==source.currency):accounts;
 const destination=destinations.find(a=>a.id===fx.destination);
 const account=accounts.find(a=>a.id===match.account);
 const sent=parseLedgerAmount(fx.sent),received=parseLedgerAmount(fx.received),balance=parseLedgerAmount(match.amount,{signed:true});
 const canExchange=new Set(accounts.map(a=>a.currency)).size>1;
 return <>
  <details><summary>تحويل بين عملات حساباتي</summary>
   <p className="muted">سجّل تحويل حصل بالفعل: اكتب اللي خرج واللي وصلك فعلًا. كل مبلغ يظهر في حسابه وعملته، ومش هيتحسب دخل أو مصروف. ميزانيتي مش بتحوّل فلوس.</p>
   {!canExchange?<p>أضف حسابًا أو كاش بالعملة التانية الأول من «إضافة حساب جديد».</p>:
   <form className="form" onSubmit={e=>{
    e.preventDefault();
    if(!source||!destination||sent===null||received===null||!fx.date||fx.date>today)return;
    transfer.save('budget_fx_transfers',{source_account_id:source.id,source_currency:source.currency,source_amount:sent,
     destination_account_id:destination.id,destination_currency:destination.currency,destination_amount:received,
     occurred_on:fx.date,note:fx.note.trim()},()=>setFx(emptyFx(today)));
   }}>
    <label>من حساب<AccountSelect value={fx.source} accounts={accounts} onChange={id=>setFx({...fx,source:id,destination:''})}/></label>
    <label>إلى حساب<AccountSelect value={fx.destination} accounts={destinations} onChange={id=>setFx({...fx,destination:id})}/></label>
    <label>المبلغ اللي خرج {source?'('+source.currency+')':''}<input dir="ltr" required inputMode="decimal" maxLength={17} value={fx.sent} onChange={e=>setFx({...fx,sent:e.target.value})}/></label>
    <label>المبلغ اللي وصل فعلًا {destination?'('+destination.currency+')':''}<input dir="ltr" required inputMode="decimal" maxLength={17} value={fx.received} onChange={e=>setFx({...fx,received:e.target.value})}/></label>
    <label>تاريخ التحويل<input type="date" required max={today} value={fx.date} onChange={e=>setFx({...fx,date:e.target.value})}/></label>
    <label>ملاحظة (اختياري)<input maxLength={300} value={fx.note} onChange={e=>setFx({...fx,note:e.target.value})}/></label>
    {sent!==null&&received!==null&&source&&destination&&<p>يُخصم <bdi>{money(sent,source.currency)}</bdi> من {source.name} ويُضاف <bdi>{money(received,destination.currency)}</bdi> إلى {destination.name}.</p>}
    <div className="form-actions"><button className="btn" disabled={transfer.saving||!source||!destination||sent===null||received===null||!fx.date||fx.date>today}>{transfer.saving?'جارٍ الحفظ…':'سجّل التحويل'}</button></div>
    <LedgerNotice notice={transfer.notice}/>
   </form>}
   <button type="button" className="quiet" onClick={openHistory}>شوف التحويلات في سجل الحركات</button>
  </details>
  {accounts.length>0&&<details><summary>مطابقة الرصيد</summary>
   <p className="muted">لو الرصيد من البنك دلوقتي، سجّل الأول الحركات والتحويلات اللي حصلت قبل المطابقة. بعد الحفظ، أي حركة جديدة بتاريخ النهارده أو بعده هتعدّل الرصيد. لو ضفت مصروفًا قديمًا داخل في الرصيد بالفعل، علّمه إنه محسوب في الرصيد. تقدر كمان تثبّت رصيد آخر يوم قديم.</p>
   <form className="form" onSubmit={e=>{
    e.preventDefault();
    if(!account||balance===null||!match.date||match.date>today||!match.confirmed)return;
    reconciliation.save('budget_balance_checkpoints',{account_id:account.id,currency:account.currency,as_of:match.basis==='current'?today:match.date,balance,basis:match.basis},()=>setMatch(emptyBalance(today)));
   }}>
    <label>الحساب للمطابقة<AccountSelect value={match.account} accounts={accounts} onChange={id=>setMatch({...match,account:id,confirmed:false})}/></label>
    <label>نوع المطابقة<select value={match.basis} onChange={e=>setMatch({...match,basis:e.target.value,confirmed:false})}><option value="current">الرصيد دلوقتي</option><option value="closing">الرصيد في آخر يوم محدد</option></select></label>
    <label>الرصيد من البنك {account?'('+account.currency+')':''}<input dir="ltr" required inputMode="decimal" maxLength={18} value={match.amount} onChange={e=>setMatch({...match,amount:e.target.value,confirmed:false})}/></label>
    {match.basis==='closing'&&<label>تاريخ الرصيد<input type="date" required max={today} value={match.date} onChange={e=>setMatch({...match,date:e.target.value,confirmed:false})}/></label>}
    <label className="balance-checkbox"><span><input type="checkbox" checked={match.confirmed} onChange={e=>setMatch({...match,confirmed:e.target.checked})}/> {match.basis==='current'?'أؤكد إن ده الرصيد الحالي وإنّي راجعت الحركات القديمة':'أؤكد إن ده رصيد آخر اليوم، شامل حركات اليوم كله'}</span></label>
    <div className="form-actions"><button className="btn" disabled={reconciliation.saving||!account||balance===null||!match.date||match.date>today||!match.confirmed}>{reconciliation.saving?'جارٍ الحفظ…':'احفظ المطابقة'}</button></div>
    <LedgerNotice notice={reconciliation.notice}/>
   </form>
  </details>}
 </>;
}

export function FxHistory({userId,start,end,accounts,filters,revision}) {
 const [result,setResult]=useState(null);
 const key=[userId,start,end,revision].join('/');
 useEffect(()=>{
  const abort=new AbortController();
  (async()=>{
   try{
    const rows=[],pageSize=250;
    for(let offset=0;;offset+=pageSize){
     const {data,error}=await supabase.from('budget_fx_transfers').select('id,source_account_id,source_currency,source_amount,destination_account_id,destination_currency,destination_amount,occurred_on,note,created_at')
      .eq('user_id',userId).gte('occurred_on',start).lt('occurred_on',end)
      .order('occurred_on',{ascending:false}).order('created_at',{ascending:false}).order('id',{ascending:false})
      .range(offset,offset+pageSize-1).abortSignal(abort.signal);
     if(abort.signal.aborted)return;
     if(error){setResult({key,error:missingLedgerSchema(error)?'not-active':'load'});return;}
     rows.push(...(data??[]));
     if((data?.length??0)<pageSize)break;
    }
    if(!abort.signal.aborted)setResult({key,rows});
   }catch{if(!abort.signal.aborted)setResult({key,error:'load'});}
  })();
  return ()=>abort.abort();
 },[key,userId,start,end]);
 const active=result?.key===key?result:null;
 const data=filterFxHistory(active?.rows??[],filters), name=id=>accounts.find(a=>a.id===id)?.name??'حساب';
 if(filters.kind||filters.category||active?.error==='not-active')return null;
 return <section aria-labelledby="fx-history-title">
  <h3 id="fx-history-title">تحويلات العملات</h3>
  <p className="muted">تحركات بين حساباتك فقط. مش داخلة في إجمالي الدخل والمصروف أو تصديرهم.</p>
  {!active?<p className="muted" role="status">جارٍ تحميل التحويلات…</p>:active.error?<p role="alert">تعذّر عرض التحويلات دلوقتي.</p>:
   !data.length?<p className="muted">مفيش تحويلات عملة مطابقة للفلاتر دي.</p>:
   <ul className="history">{data.map(x=><li key={x.id}><div className="history-main">
    <strong><bdi>{name(x.source_account_id)}</bdi> ← <bdi>{name(x.destination_account_id)}</bdi></strong>
    <div className="history-meta"><time dateTime={x.occurred_on}><bdi>{x.occurred_on}</bdi></time></div>
    {x.note&&<p className="muted">{x.note}</p>}
   </div><div><span>خرج <bdi>{money(x.source_amount,x.source_currency)}</bdi></span><br/><span>وصل <bdi>{money(x.destination_amount,x.destination_currency)}</bdi></span></div></li>)}</ul>}
 </section>;
}
