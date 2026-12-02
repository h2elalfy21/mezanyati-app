'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {supabase} from '../lib/supabase';
import {BudgetCoach} from './budget-coach.jsx';
import {personalFundingSnapshot} from './budget-coach.mjs';
import {defaultFamilyLanding} from './family/default-landing.mjs';
import {ReceiptPanel,putReceipt,receiptError,receiptList} from './receipts';
import {duplicateMatch,protectedTransactionId,transactionKey} from '../lib/duplicate-transactions.mjs';
import {choosePaymentAccount,mergeInvoiceAmount,invoiceNote,debitFromBalances} from '../lib/receipt-payment.mjs';
import {ReceiptScan} from './receipt-scan';
import {receiptDraftNote} from '../lib/receipt-details.mjs';
import {paymentMethods,isCash,isCredit} from '../lib/receipt-inference.mjs';
import {Portfolio} from './portfolio';
import {AccountLedgerActions,FxHistory} from './account-ledger';
import {BankStatement} from './bank-statement';
import {missingLedgerSchema} from '../lib/fx-ledger.mjs';
import {exportFields,exportHeaders,makeXlsx} from '../lib/exports.mjs';
import {monthBounds,monthlySummary,monthlyAnalytics,filterHistory,rowKind,chronologicalHistory,groupHistory,recordedTime,currencyCodes} from '../lib/transactions.mjs';

const currencyLabels={AED:'الدرهم الإماراتي',EGP:'الجنيه المصري',SAR:'الريال السعودي',USD:'الدولار الأمريكي'};
const currencies=Object.fromEntries(currencyCodes.map(code=>[code,currencyLabels[code]]));
const kinds={expense:'مصروف',income:'دخل',debt:'دين / التزام'};
const categories=['راتب','طعام','إيجار','مواصلات','فواتير','أسرة مصر','تحويل','سفر','كريدت كارد','مدخرات','تسوق','أخرى'];
const dateToday=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Dubai'});
const freshForm=(month)=>({kind:'expense',amount:'',currency:'AED',category:'طعام',note:'',account_id:'',payment_method:'',invoice_amount:'',invoice_currency:'',balance_before:'',balance_after:'',recipient_amount:'',recipient_currency:'EGP',occurred_on:dateToday().startsWith(month)?dateToday():month+'-01'});
const money=(n,c)=>new Intl.NumberFormat('ar-AE',{style:'currency',currency:c,maximumFractionDigits:2}).format(n);
const dateLabel=(day)=>day?new Intl.DateTimeFormat('ar-AE',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(day+'T12:00:00Z')):'—';
const monthLabel=(month)=>new Intl.DateTimeFormat('ar-AE',{year:'numeric',month:'long',timeZone:'UTC'}).format(new Date(month+'-01T12:00:00Z'));
const filterDefaults={currency:'',kind:'',category:'',date:'',account:''};
const accountDefaults={name:'',currency:'AED',opening:''};
const mainTabs=[['overview','الرئيسية','home'],['statement','المطابقة','check'],['history','الحركات','list'],['accounts','الحسابات','wallet']];
const planTabs=[['analytics','التحليل','chart'],['commitments','الالتزامات','flag'],['investments','الاستثمارات','growth']];
const paths={check:'M8 3H5v18h14V7l-4-4H8z M8 13l3 3 5-6',home:'M3 11 12 4l9 7v9H3z M9 20v-6h6v6',list:'M8 6h12M8 12h12M8 18h12M4 6h.1M4 12h.1M4 18h.1',wallet:'M4 7h15a1 1 0 0 1 1 1v11H4a1 1 0 0 1-1-1V7a2 2 0 0 1 2-2l12-2v4m4 4h-5a2 2 0 0 0 0 4h5',chart:'M4 4v16h16M8 16v-5m5 5V8m5 8V5',flag:'M5 21V4m0 1h13l-3 4 3 4H5',growth:'m4 17 6-6 4 4 6-8m-6 0h6v6',plus:'M12 5v14M5 12h14',sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m0-14-1.5 1.5m-11 11L5 19m7-12a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z',moon:'M20.5 15A8.6 8.6 0 0 1 9 3.5 8.6 8.6 0 1 0 20.5 15Z'};
function UiIcon({name}){return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>}
function ThemeToggle(){
 const [theme,setTheme]=useState(null);
 useEffect(()=>{setTheme(document.documentElement.dataset.theme||'dark')},[]);
 const next=theme==='light'?'dark':'light';
 const label=next==='light'?'نهاري':'ليلي';
 return <button className="btn secondary theme-toggle" type="button" aria-label={'تفعيل الوضع '+(next==='light'?'النهاري':'الليلي')} onClick={()=>{document.documentElement.dataset.theme=next;setTheme(next);try{localStorage.setItem('mezanyati-theme',next)}catch{}}}><UiIcon name={next==='light'?'sun':'moon'}/><span>{label}</span></button>;
}
function CurrencyPicker({value,onChange}){return <label className="currency-picker">العملة المعروضة<select aria-label="العملة المعروضة" value={value} onChange={e=>onChange(e.target.value)}>{Object.entries(currencies).map(([code,label])=><option key={code} value={code}>{label} · {code}</option>)}</select></label>}
function AccountIcon({name}){
 const bank=name.trim().toUpperCase();
 const cash=/كاش|نقد|\bcash\b/i.test(name);
 if(bank==='FAB'||bank==='DIB')return <span className={'account-art account-art-'+bank.toLowerCase()} aria-hidden="true"><svg viewBox="0 0 32 32" fill="none"><path d="M5 12 16 6l11 6H5ZM8 15v8m8-8v8m8-8v8M5 26h22" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg><bdi>{bank}</bdi></span>;
 return <span className="account-art" aria-hidden="true">{cash?<svg viewBox="0 0 32 32" fill="none"><rect x="4" y="9" width="24" height="14" rx="3" stroke="currentColor" strokeWidth="2"/><circle cx="16" cy="16" r="3" stroke="currentColor" strokeWidth="2"/><path d="M8 16h1m14 0h1" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>:<svg viewBox="0 0 32 32" fill="none"><rect x="4" y="8" width="24" height="16" rx="3" stroke="currentColor" strokeWidth="2"/><path d="M4 14h24m-18 5h4" stroke="currentColor" strokeWidth="2"/></svg>}</span>;
}
function AccountPicker({accounts,currency,value,onChange,expense}){
 const sorted=[...accounts].sort((a,b)=>Number(b.currency===currency)-Number(a.currency===currency));
 return <fieldset className="account-picker"><legend>{expense?'دفعت منين؟':'الحساب أو الكاش'}</legend>
 {expense&&<p className="muted payment-source-hint">اختار البنك أو الكارت أو الكاش مباشرة.</p>}
 <div className="account-options">
 {sorted.map(a=>{const disabled=!expense&&a.currency!==currency;return <label key={a.id} className={'account-choice'+(disabled?' account-unavailable':'')}><input type="radio" name="account_id" value={a.id} checked={value===a.id} onChange={()=>onChange(a)} disabled={disabled} required={!disabled}/><span className="account-face"><AccountIcon name={a.name}/><strong><bdi>{a.name}</bdi></strong><span className="account-card-balance muted"><bdi>{a.currency}</bdi>{a.currency!==currency?' · عملة مختلفة':''}</span></span></label>})}
 </div></fieldset>;
}
function Figure({label,value,currency,tone}){
 return <div className="figure"><span>{label}</span><strong className={tone}><bdi>{money(value,currency)}</bdi></strong></div>;
}
function FundingSummary({currency,funding,personalBalance,status,excluded}){
 return <section className="panel funding" aria-labelledby="funding-title">
 <div className="section-heading"><div><div className="eyebrow">الرصيد والحركة</div><h2 id="funding-title">حسبة الرصيد المسجّل</h2></div><bdi className="tag">{currency}</bdi></div>
 {funding?<><div className="funding-total"><Figure label="المتبقي حسب السجل للفترة المعروضة" value={Number(funding.ending_balance)} currency={currency}/></div>
 <div className="figures"><Figure label="الرصيد قبل حركات الفترة" value={Number(funding.base_balance)} currency={currency}/><Figure label="+ دخل الحسابات" value={Number(funding.inflows)} currency={currency}/><Figure label="− خارج من الحسابات" value={Number(funding.outflows)} currency={currency}/></div>
 {personalBalance&&<div className="analytics-signal">
  <strong>نسبة الصرف من الرصيد المتاح: <bdi>{personalBalance.share===null?'غير متاحة':percent(personalBalance.share)}</bdi></strong>
  <p>خرج <bdi>{money(personalBalance.expense/100,currency)}</bdi> من إجمالي <bdi>{money(personalBalance.available/100,currency)}</bdi> متاح خلال الفترة.</p>
  <p className="muted">المتاح يشمل رصيد أول الفترة وأي دخل وصل، بعد صافي تحويلات العملة وتسويات الرصيد. التحويل بين حساباتك مش مصروف.</p>
 </div>}
 {Number(funding.fx_net)!==0&&funding.fx_net!=null&&<p>صافي تحويلات العملة: <bdi>{money(Number(funding.fx_net),currency)}</bdi></p>}
 {Number(funding.reconciliation_net)!==0&&funding.reconciliation_net!=null&&<p>فرق مطابقة الرصيد: <bdi>{money(Number(funding.reconciliation_net),currency)}</bdi></p>}
 <p className="muted">ده رصيد دفتر «ميزانيتي»، مش قراءة مباشرة من البنك. الحركات المحتسبة في الرصيد الافتتاحي ما بتتحسبش تاني.</p></>:<p className="muted">{status==='error'?'حسبة الرصيد مش متاحة دلوقتي. الأرقام المسجّلة في الحسابات ما اتغيّرتش.':status==='ready'?'مفيش حساب مسجّل بالعملة دي للفترة المعروضة.':'جارٍ حساب الرصيد…'}</p>}
 {excluded>0&&<p className="muted">فيه {excluded} حركة في سجل الشهر من غير حساب نقدي، أو محسوبة في الرصيد الافتتاحي، أو بعد النهارده. بتظهر في السجل، لكن مش بتتضاف في الحسبة دي.</p>}
 </section>;
}

function BudgetGuide({currency,ranked}){
 const [paid,setPaid]=useState(''),[alternative,setAlternative]=useState('');
 const likely=ranked.filter(x=>['تسوق','طعام','فواتير','سفر'].includes(x.name)).slice(0,3);
 const saving=paid!==''&&alternative!==''&&Number(paid)>0&&Number(alternative)>=0?Math.max(0,Math.round((Number(paid)-Number(alternative))*100)/100):null;
 return <section className="panel budget-guide" aria-labelledby="budget-guide-title"><h2 id="budget-guide-title">اقتراحات مافريك</h2>
 <ol><li><strong>راجع الصرف:</strong> {likely.length?<>ابدأ بـ {likely.map(x=>x.name+' ('+money(x.amount,currency)+')').join('، ')}. راجع الفواتير عشان تفرّق بين الضروري، اللي تقدر تستغنى عنه، واللي تلاقي له بديل أرخص.</>:'راجع أي مشتريات اختيارية أو اشتراكات مش بتستخدمها. مفيش بيانات كفاية هنا أحكم على بند بعينه.'}</li>
 <li><strong>رتّب الادخار:</strong> غطّي الضروريات والمدفوعات المستحقة الأول. حط حد أسبوعي للكماليات، وخلي التوفير المحقّق جزء من احتياطي طوارئ منفصل.</li>
 <li><strong>فكّر في الاستثمار بعد كده:</strong> بعد احتياطي الطوارئ والديون عالية التكلفة، فكّر في استثمار طويل الأجل يناسب هدفك وقدرتك على تحمل الخسارة. الرصيد الحالي مش كله فائض للاستثمار.</li></ol>
 <div className="compare-price"><h3>قارن ببديل أرخص</h3><p className="muted">قارن نفس الكمية والجودة، بعد التوصيل والرسوم.</p><div className="form"><label>السعر المدفوع<input type="number" min="0" step="0.01" dir="ltr" inputMode="decimal" value={paid} onChange={e=>setPaid(e.target.value)}/></label><label>سعر البديل<input type="number" min="0" step="0.01" dir="ltr" inputMode="decimal" value={alternative} onChange={e=>setAlternative(e.target.value)}/></label></div>
 {saving!==null&&<p role="status">{saving>0?<>توفير محتمل: <strong><bdi>{money(saving,currency)}</bdi></strong></>:'مفيش توفير بالسعر ده.'}</p>}</div></section>;
}

function CurrencySummary({currency,summary}){
 return <section className="panel currency-card"><div className="currency-heading"><h2><span className="signal-dot" aria-hidden="true"/>{currencies[currency]}</h2><bdi className="tag">{currency}</bdi></div>
 <p className="muted ledger-caption">إجماليات الحركات زي ما اتسجلت، وليست الرصيد المتاح.</p>
 <details className="ledger-caption"><summary>فرق الدخل والمصروفات المسجّلة</summary><Figure label="فرق الشهر فقط، من غير الرصيد السابق" value={summary.income-summary.expense} currency={currency}/></details>
 <div className="figures"><Figure label="الدخل" value={summary.income} currency={currency}/><Figure label="المصروفات" value={summary.expense} currency={currency}/><Figure label="الديون المسجلة" value={summary.debt} currency={currency}/></div></section>;
}

const percent=(value)=>new Intl.NumberFormat('ar-AE',{style:'percent',maximumFractionDigits:1}).format(value);
const dayNumber=new Intl.NumberFormat('ar-AE',{useGrouping:false});
function MetricBar({share,tone}){
 return <span className={'analytics-track '+tone} aria-hidden="true"><span style={{width:`${Math.min(share,1)*100}%`}}/></span>;
}
function CurrencyAnalytics({currency,analytics}){
 const {active,maxWeek,weeks,categories:ranked}=analytics;
 return <section className="analytics-card" aria-labelledby={'analytics-'+currency}>
 <div className="currency-heading"><h3 id={'analytics-'+currency}>{currencies[currency]}</h3><bdi className="tag">{currency}</bdi></div>
 {!active?<p className="analytics-empty muted">لا دخل أو مصروفات مؤهلة للتحليل بهذه العملة هذا الشهر.</p>:<>
 <h4>حركة الدخل والمصروفات خلال الشهر</h4>
 <table className="analytics-table">
  <caption className="visually-hidden">{'الدخل والمصروفات حسب أيام الشهر، '+currencies[currency]}</caption>
  <thead><tr><th scope="col">الأيام</th><th scope="col"><span className="analytics-legend income-track"/>الدخل</th><th scope="col"><span className="analytics-legend expense-track"/>المصروفات</th></tr></thead>
  <tbody>{weeks.map(week=><tr key={week.start}><th scope="row"><bdi>{dayNumber.format(week.start)}–{dayNumber.format(week.end)}</bdi></th>
   <td><bdi>{money(week.income,currency)}</bdi><MetricBar share={week.income/maxWeek} tone="income-track"/></td>
   <td><bdi>{money(week.expense,currency)}</bdi><MetricBar share={week.expense/maxWeek} tone="expense-track"/></td>
  </tr>)}</tbody>
 </table>
 <h4>أكبر المصروفات حسب التصنيف</h4>
 {!ranked.length?<p className="muted analytics-empty">لا توجد مصروفات مؤهلة للتحليل.</p>:<ul className="analytics-rank">{ranked.slice(0,4).map(({name,amount,share})=>
  <li key={name}><div className="analytics-line"><strong>{name}</strong><span><bdi>{money(amount,currency)}</bdi> <bdi className="analytics-share">{percent(share)}</bdi></span></div><MetricBar share={share} tone="category-track"/></li>
 )}</ul>}
 </>}</section>;
}

function HistoryPrintReport({month,rows,filters}){
 const criteria=[currencies[filters.currency],kinds[filters.kind],filters.category,filters.date,filters.account&&'حساب محدد'].filter(Boolean);
 const number=new Intl.NumberFormat('ar-AE',{maximumFractionDigits:2});
 return <section className="export-print-report" dir="rtl">
  <header><h1>ميزانيتي | سجل العمليات</h1><p>{monthLabel(month)} · {rows.length} عملية</p>
   {criteria.length>0&&<p>الفلاتر: {criteria.map((item,i)=><bdi key={i}>{i>0?' · ':''}{item}</bdi>)}</p>}
  </header>
  <table><thead><tr>{exportHeaders.map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
   <tbody>{rows.map(row=><tr key={row.id}>{exportFields(row).map((cell,i)=><td key={i}><bdi>{typeof cell==='number'?number.format(cell):cell||'—'}</bdi></td>)}</tr>)}</tbody>
  </table>
 </section>;
}

export default function Home(){
 const [session,setSession]=useState(null),[loading,setLoading]=useState(true),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[authMode,setAuthMode]=useState('login'),[authNotice,setAuthNotice]=useState(null);
 const duplicateOverride=useRef(null),receiptDateHint=useRef(null);
 const [month,setMonth]=useState(()=>dateToday().slice(0,7)),[tab,setTab]=useState('overview'),[saving,setSaving]=useState(false),[operation,setOperation]=useState(null),[revision,reload]=useState(0);
 const [form,setForm]=useState(()=>freshForm(dateToday().slice(0,7)));
 const [filters,setFilters]=useState(filterDefaults);
 const [displayCurrency,setDisplayCurrency]=useState('AED');
 const [snapshot,setSnapshot]=useState(null);
 const [fundingState,setFundingState]=useState(null);
 const userId=session?.user?.id;
 const [accountState,setAccountState]=useState(null),[accountForm,setAccountForm]=useState(accountDefaults);
 const accountPending=useRef(false);
 const accountsReady=accountState?.userId===userId&&accountState?.status==='ready';
 const accounts=accountsReady?accountState.rows:[];
 const liquidAccounts=accounts.filter(a=>!isCredit(a.name));
 const accountOptions=accounts.filter(a=>a.currency===form.currency);
 const chosenAccount=accountOptions.find(a=>a.id===form.account_id);
 const foreignReceipt=form.kind==='expense'&&form.invoice_currency&&form.invoice_currency!==form.currency;
 const balanceDebit=foreignReceipt?debitFromBalances(form.balance_before,form.balance_after):null;
 const compatibleMethods=Object.entries(paymentMethods).filter(([id])=>!['cash','credit'].includes(id));
 function sourceChange(a){setForm(f=>({...choosePaymentAccount(f,a),...(f.account_id!==a.id?{balance_before:'',balance_after:''}:{}),payment_method:isCash(a.name)?'cash':isCredit(a.name)?'credit':['debit','card','wallet','transfer'].includes(f.payment_method)?f.payment_method:''}))}
 function applyReceipt(s,onlyEmpty=false){setForm(f=>{
  const merged=mergeInvoiceAmount(f,s,onlyEmpty);
  if(onlyEmpty&&f.amount)return merged;
  return {...merged,category:s.category||f.category,payment_method:s.payment||f.payment_method,recipient_amount:s.recipientAmount?String(s.recipientAmount):f.recipient_amount,recipient_currency:s.recipientCurrency||f.recipient_currency,note:f.note||receiptDraftNote(s.details,s.currency)};
 })}
 const accountName=new Map(accounts.map(x=>[x.id,x.name]));
 const requestKey=userId?userId+'/'+month+'/'+revision:null;
 const active=requestKey && snapshot?.key===requestKey?snapshot:null;
 const items=active?.status==='ready'?active.rows:[];
 useEffect(()=>{
  if(!supabase){setLoading(false);return}
  let alive=true, eventSeen=false;
  supabase.auth.getSession().then(({data,error})=>{
   if(!alive||eventSeen)return;
   setSession(data?.session??null);
   if(error)setAuthNotice({error:true,text:error.message});
   setLoading(false);
  }).catch(()=>{if(alive&&!eventSeen){setAuthNotice({error:true,text:'تعذّر التحقق من تسجيل الدخول.'});setLoading(false)}});
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_e,s)=>{
   eventSeen=true;
   setSession(s);
   setLoading(false);
   if(s)setAuthNotice(null);
  });
  return()=>{alive=false;subscription.unsubscribe()};
 },[]);
 useEffect(()=>{
  if(!userId)return;
  const abort=new AbortController();
  defaultFamilyLanding(supabase,userId,window.location.search,abort.signal).then(open=>{
   if(open&&!abort.signal.aborted)window.location.replace('/family');
  });
  return ()=>abort.abort();
 },[userId]);
 useEffect(()=>{
  if(!userId)return;
  let alive=true;
  const abort=new AbortController();
  (async()=>{
   try{
    const {start,end}=monthBounds(month);
    const result=[];
    const pageSize=250;
    for(let offset=0;;offset+=pageSize){
     const {data,error}=await supabase.from('transactions').select('*')
      .eq('user_id',userId).gte('occurred_on',start).lt('occurred_on',end)
      .order('occurred_on',{ascending:false}).order('id',{ascending:false})
      .range(offset,offset+pageSize-1).abortSignal(abort.signal);
     if(!alive)return;
     if(error)throw error;
     result.push(...(data??[]));
     if(!data||data.length<pageSize)break;
    }
    setSnapshot({key:requestKey,status:'ready',rows:result});
   }catch{
    if(alive)setSnapshot({key:requestKey,status:'error'});
   }
  })();
  return()=>{alive=false;abort.abort()};
 },[requestKey,userId,month]);
 useEffect(()=>{
  if(!userId)return;
  let alive=true;
  const abort=new AbortController();
  (async()=>{
   try{
    const {data,error}=await supabase.rpc('budget_account_balances').abortSignal(abort.signal);
    if(error)throw error;
    if(alive)setAccountState({userId,status:'ready',rows:data??[]});
   }catch{if(alive)setAccountState({userId,status:'error'})}
  })();
  return()=>{alive=false;abort.abort()};
 },[userId,revision]);
 useEffect(()=>{
  if(!userId)return;
  const ac=new AbortController(),{start,end}=monthBounds(month);
  (async()=>{try{const args={date_start:start,date_end:end};
    let {data,error}=await supabase.rpc('budget_month_funding_v2',args).abortSignal(ac.signal);
    if(!ac.signal.aborted&&missingLedgerSchema(error))({data,error}=await supabase.rpc('budget_month_funding',args).abortSignal(ac.signal));
    if(!ac.signal.aborted)setFundingState({key:requestKey,status:error?'error':'ready',rows:error?[]:data??[]});
  }catch{if(!ac.signal.aborted)setFundingState({key:requestKey,status:'error',rows:[]})}})();
  return ()=>ac.abort();
 },[userId,month,requestKey]);
 const fundingReady=fundingState?.key===requestKey?fundingState:null;
 const funding=fundingReady?.rows.find(row=>row.currency===displayCurrency);
 const personalBalance=personalFundingSnapshot(funding);
 const today=dateToday();
 const excluded=items.filter(t=>t.currency===displayCurrency&&['income','expense'].includes(rowKind(t))&&(!t.account_id||t.included_in_opening||t.occurred_on>today||isCredit(accountName.get(t.account_id)))).length;
 const totals=useMemo(()=>monthlySummary(items),[items]);
 const visible=useMemo(()=>chronologicalHistory(filterHistory(items,filters).filter(x=>!filters.account||x.account_id===filters.account)).map(x=>({...x,accountName:accountName.get(x.account_id)})),[items,filters,accountState]);
 const days=useMemo(()=>groupHistory(visible),[visible]);
 const choices=useMemo(()=>Array.from(new Set(items.map(x=>x.category).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'ar')),[items]);
 const analytics=useMemo(()=>monthlyAnalytics(items,month),[items,month]);
 const selectedCount=Object.values(filters).filter(Boolean).length;
 const updateFilter=(key,value)=>setFilters(q=>({...q,[key]:value}));
 const navigate=(next)=>{if(next!=='add'){duplicateOverride.current=null;receiptDateHint.current=null}setTab(next);setOperation(null);window.scrollTo(0,0)};
 const [pendingAuth,setPendingAuth]=useState(false);
 const removePending=useRef(new Set());
 const savePending=useRef(false);
 const refresh=useCallback(()=>reload(x=>x+1),[]);
 function chooseMonth(value){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(value))return;
  setMonth(value);setFilters(filterDefaults);setOperation(null);
 }
 function startForm(){setForm(freshForm(month));navigate('add')}
 function downloadExcel(){
  if(!visible.length)return;
  let url;
  try{
   url=URL.createObjectURL(makeXlsx(visible));
   const link=document.createElement('a');
   link.href=url;link.download='Mezanyati-'+month+'.xlsx';
   document.body.append(link);
   try{link.click()}finally{link.remove()}
  }catch{setOperation({error:true,text:'تعذّر إنشاء ملف Excel. حاول مرة أخرى.'})}
  finally{if(url)setTimeout(()=>URL.revokeObjectURL(url),60000)}
 }

 async function auth(event){
  event.preventDefault();if(pendingAuth)return;
  setPendingAuth(true);setAuthNotice(null);
  try{
   const {data,error}=authMode==='login'?await supabase.auth.signInWithPassword({email,password}):await supabase.auth.signUp({email,password});
   if(error)setAuthNotice({error:true,text:error.message});
   else if(authMode==='signup'&&!data?.session)setAuthNotice({text:'راجع بريدك الإلكتروني لتأكيد الحساب.'});
  }catch{setAuthNotice({error:true,text:'تعذّر الاتصال. حاول مرة أخرى.'})}
  finally{setPendingAuth(false)}
 }
 async function addAccount(event){
  event.preventDefault();if(!userId||accountPending.current||!accountsReady)return;
  const fields=new FormData(event.currentTarget);
  const name=String(fields.get('account_name')||'').trim(),currency=String(fields.get('account_currency')||'');
  const opening=String(fields.get('opening_balance')??'').trim(),balance=Number(opening);
  if(!name||!currencies[currency]||opening===''||!Number.isFinite(balance)||Math.abs(balance)>999999999999.99){
   setOperation({error:true,text:'راجع اسم الحساب والعملة والرصيد.'});return
  }
  accountPending.current=true;setSaving(true);setOperation(null);
  try{
   const {error}=await supabase.from('budget_accounts').insert({user_id:userId,name,currency,opening_balance:balance});
   if(error){setOperation({error:true,text:error.code==='23505'?'الحساب ده متسجل بنفس الاسم والعملة.':'تعذّر حفظ الحساب. حاول مرة أخرى.'});return}
   setAccountForm(accountDefaults);refresh();setOperation({text:'تم حفظ الحساب ورصيده الحالي.'});
  }catch{setOperation({error:true,text:'تعذّر التحقق من الحفظ. راجع الحسابات قبل المحاولة مرة أخرى.'})}
  finally{accountPending.current=false;setSaving(false)}
 }
 async function add(event){
  event.preventDefault();if(!session||savePending.current)return;
  const fields=new FormData(event.currentTarget);
  const occurredOn=String(fields.get('occurred_on')||'');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(occurredOn)){setOperation({error:true,text:'اختر تاريخًا صالحًا.'});return}
  const accountId=String(fields.get('account_id')||'');
  if(!accountsReady||!accountOptions.some(a=>a.id===accountId)){
   setOperation({error:true,text:'اختار الحساب أو الكاش قبل الحفظ.'});return
  }
  const recipient=String(fields.get('recipient_amount')??'').trim(), recipientCurrency=String(fields.get('recipient_currency')??'');
  if(recipient&&(!Number.isFinite(Number(recipient))||Number(recipient)<=0||!Object.hasOwn(currencies,recipientCurrency))){setOperation({error:true,text:'راجع مبلغ الاستلام وعملته.'});return}
  const baseNote=recipient&&form.kind==='expense'&&form.category==='تحويل'?['مبلغ المستلم: '+Number(recipient).toFixed(2)+' '+recipientCurrency,form.note.trim()].filter(Boolean).join(' · ').slice(0,300):form.note;
  const after=foreignReceipt?form.balance_after.trim():'';
  if(after&&(!Number.isFinite(Number(after))||Math.abs(Number(after))>999999999999.99)){setOperation({error:true,text:'راجع رصيد الحساب بعد الخصم.'});return}
  const note=invoiceNote(form,baseNote);
  const noteWithBalance=after?['الرصيد بعد الخصم حسب البنك: '+Number(after).toFixed(2)+' '+form.currency,note.trim()].filter(Boolean).join(' · ').slice(0,300):note;
  const selectedSource=accountOptions.find(a=>a.id===accountId);
  const paymentMethod=isCash(selectedSource?.name)?'cash':isCredit(selectedSource?.name)?'credit':['debit','card','wallet','transfer'].includes(form.payment_method)?form.payment_method:null;
  const receipt=fields.get('receipt'),hasReceipt=receipt&&typeof receipt==='object'&&Boolean(receipt.name);
  if(hasReceipt){const issue=receiptError(receipt);if(issue){setOperation({error:true,text:issue});return}}
  savePending.current=true;setSaving(true);setOperation(null);
  try{
   const draft={user_id:session.user.id,kind:form.kind,type:form.kind,amount:Number(form.amount),currency:form.currency,category:form.category,note:noteWithBalance,occurred_on:occurredOn,...(form.kind==='expense'&&paymentMethod?{payment_method:paymentMethod}:{}),account_id:accountId,included_in_opening:fields.get('included_in_opening')==='yes'};
   const id=await protectedTransactionId(draft,hasReceipt?receipt:null);
   const receiptDate=hasReceipt?receiptDateHint.current:null;
   const days=[...new Set([occurredOn,receiptDate].filter(Boolean))];
   const [sameId,rows]=await Promise.all([
    supabase.from('transactions').select('id,occurred_on').eq('user_id',userId).eq('id',id).maybeSingle(),
    supabase.from('transactions').select('id,kind,type,amount,currency,category,note,account_id,occurred_on').eq('user_id',userId).eq('amount',draft.amount).eq('currency',draft.currency).in('occurred_on',days).limit(500)
   ]);
   if(sameId.error||rows.error){setOperation({error:true,text:'ما اتحفظتش العملية: تعذّر التأكد إنها مش متكررة. جرّب تاني.'});return}
   const prior=duplicateMatch(draft,rows.data??[],receiptDate);
   const reason=sameId.data?(hasReceipt?'نفس ملف الفاتورة اتسجل قبل كده':'نفس بيانات المعاملة اتسجلت قبل كده'):prior?.certainty==='exact'?'في عملية بنفس المبلغ والعملة والتاريخ والحساب والوصف':null;
   if(reason){
    duplicateOverride.current=null;
    setOperation({error:true,text:'ما اتحفظتش العملية: '+reason+' ('+(sameId.data?.occurred_on??prior?.match.occurred_on)+'). لو دي فاتورة لمصروف متسجل، أرفقها من سجل الحركات بدل تسجيله تاني.'});
    return;
   }
   const key=JSON.stringify([transactionKey(draft),id,prior?.match.id]);
   if(prior&&duplicateOverride.current!==key){
    duplicateOverride.current=null;
    setOperation({error:true,text:'ما اتحفظتش العملية: فيه حركة مشابهة بنفس المبلغ والعملة بتاريخ '+prior.match.occurred_on+'. راجعها الأول. لو متأكد إنها دفعة مختلفة، أكّد ده وبعدين اضغط حفظ.',confirmDistinct:()=>{duplicateOverride.current=key;setOperation({text:'تمام، اضغط حفظ لو دي دفعة مختلفة فعلًا.'})}});
    return;
   }
   duplicateOverride.current=null;
   const {data,error}=await supabase.from('transactions').insert({...draft,id}).select('id').single();
   if(error){setOperation({error:true,text:error.code==='23505'?'ما اتحفظتش العملية: نفس المعاملة اتحفظت بالفعل. راجع سجل الحركات.':'تعذّر الحفظ: '+error.message});return}
   let receiptFailed=false;
   if(hasReceipt){try{await putReceipt(userId,data.id,receipt)}catch{receiptFailed=true}}
   const savedMonth=occurredOn.slice(0,7);
   chooseMonth(savedMonth);setForm(freshForm(savedMonth));refresh();setTab('history');window.scrollTo(0,0);
   setOperation(receiptFailed?{error:true,text:'العملية اتحفظت، لكن الفاتورة ما اترفعتش. ارفعها من زر «الفاتورة» في سجل الحركات، وما تسجّلش العملية تاني.'}:{text:hasReceipt?'تم حفظ العملية والفاتورة.':'تم حفظ العملية.'});
  }catch{setOperation({error:true,text:'تعذّر التحقق من الحفظ. راجع السجل قبل المحاولة مرة أخرى.'})}
  finally{savePending.current=false;setSaving(false)}
 }
 async function remove(id){
  if(!session||removePending.current.has(id)||!confirm('حذف العملية؟'))return;
  removePending.current.add(id);setOperation(null);
  try{
   if((await receiptList(userId,id)).length){setOperation({error:true,text:'العملية عليها فاتورة. لو متأكد من الحذف، احذف المرفق من زر «الفاتورة» الأول.'});return}
   const {error}=await supabase.from('transactions').delete().eq('id',id);
   if(error)setOperation({error:true,text:'تعذّر الحذف: '+error.message});
   else refresh();
  }catch{setOperation({error:true,text:'تعذّر التحقق من الحذف. راجع السجل قبل المحاولة مرة أخرى.'})}
  finally{removePending.current.delete(id)}
 }
 async function signOut(){
  setOperation(null);setAuthNotice(null);
  const {error}=await supabase.auth.signOut().catch(()=>({error:true}));
  if(error){setOperation({error:true,text:'تعذّر تسجيل الخروج. حاول مرة أخرى.'});return}
  setSnapshot(null);setAccountState(null);setAccountForm(accountDefaults);setFilters(filterDefaults);setTab('overview');setPassword('');setForm(freshForm(month));setOperation(null);
 }
 if(!supabase)return <main className="auth panel"><h1>ميزانيتي</h1><p>إعدادات الاتصال بقاعدة البيانات غير متوفرة في بيئة النشر.</p></main>;
 if(loading)return <main className="auth panel" role="status">جارٍ التحقق من تسجيل الدخول…</main>;
 if(!session)return <main className="auth panel"><div className="auth-head"><div className="eyebrow">الميزانية الشخصية</div><ThemeToggle/></div><h1>ميزانيتي</h1><p className="muted">سجّل دخولك لمتابعة ميزانيتك.</p>
 <form className="auth-form" onSubmit={auth}><label>البريد الإلكتروني<input type="email" dir="ltr" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>كلمة المرور<input type="password" dir="ltr" autoComplete={authMode==='login'?'current-password':'new-password'} minLength={6} value={password} onChange={e=>setPassword(e.target.value)} required/></label><button className="btn" disabled={pendingAuth}>{pendingAuth?'جارٍ الاتصال…':authMode==='login'?'تسجيل الدخول':'إنشاء حساب'}</button></form>
 <button className="btn secondary" onClick={()=>{setAuthMode(authMode==='login'?'signup':'login');setAuthNotice(null)}} disabled={pendingAuth}>{authMode==='login'?'إنشاء حساب':'العودة لتسجيل الدخول'}</button>
 {authNotice&&<p className={'notice '+(authNotice.error?'notice-error':'')} role={authNotice.error?'alert':'status'}>{authNotice.text}</p>}</main>;
 const readiness=!active?<div className="panel state" role="status">جارٍ تحميل عمليات الشهر…</div>:active.status==='error'?<div className="panel state" role="alert"><p>تعذّر تحميل عمليات الشهر. الأرقام غير متاحة حاليًا.</p><button className="btn secondary" onClick={refresh}>إعادة المحاولة</button></div>:null;
 return <main className={tab==='statement'?'wrap statement-view':'wrap'}>
 <header className="masthead"><div className="brand"><span className="brand-mark" aria-hidden="true">م</span><div><strong>ميزانيتي</strong><div className="muted">مساحتك المالية</div></div></div><div className="header-actions"><a className="btn secondary" href="/family">مصروف العيلة</a><ThemeToggle/><button className="btn secondary signout" onClick={signOut}>خروج</button></div></header>
 <section className="hero compact-hero"><div><div className="eyebrow hero-kicker"><span aria-hidden="true"/> ميزانيتك في لمحة</div><h1>{monthLabel(month)}</h1></div><button className="btn primary-action" onClick={startForm}><UiIcon name="plus"/>إضافة عملية</button></section>
 <nav className="workspace-nav" aria-label="أقسام ميزانيتي">
  <div className="tabs main-tabs">{mainTabs.map(([id,label,icon])=><button type="button" key={id} aria-current={tab===id?'page':undefined} onClick={()=>navigate(id)}><UiIcon name={icon}/>{label}</button>)}</div>
  <div className="plan-tabs" aria-label="التخطيط">{planTabs.map(([id,label,icon])=><button className="btn secondary" type="button" key={id} aria-current={tab===id?'page':undefined} onClick={()=>navigate(id)}><UiIcon name={icon}/>{label}</button>)}</div>
 </nav>
 {(tab==='overview'||tab==='history'||tab==='analytics')&&<div className="view-controls"><label className="month-label">الشهر<input aria-label="اختر الشهر" type="month" value={month} onChange={e=>chooseMonth(e.target.value)}/></label>{tab!=='history'&&<CurrencyPicker value={displayCurrency} onChange={setDisplayCurrency}/>}</div>}
 {tab==='overview'&&active?.status==='ready'&&<BudgetCoach scope="personal" userId={userId} rows={items} month={month} currency={displayCurrency} today={today} personalBalance={personalBalance}/>}
 {operation&&<div className={'notice '+(operation.error?'notice-error':'')} role={operation.error?'alert':'status'}>{operation.text}{operation.confirmDistinct&&<button type="button" className="btn secondary" onClick={operation.confirmDistinct}>دي دفعة مختلفة</button>}<button className="quiet" aria-label="إغلاق التنبيه" onClick={()=>setOperation(null)}>×</button></div>}
 {(tab==='commitments'||tab==='investments')&&<Portfolio key={userId+'/'+tab} userId={userId} kind={tab==='commitments'?'commitment':'investment'} currencies={currencies}/>}
 {(tab==='overview'||tab==='accounts')&&<section className="panel" aria-labelledby="accounts-heading">
  <div className="section-heading"><div><h2 id="accounts-heading">الحسابات والأرصدة</h2><p className="muted">رصيدك في البنك والكاش، منفصل عن صافي الشهر.</p></div>
  {tab==='overview'&&<button className="btn secondary" onClick={()=>navigate('accounts')}>إدارة الحسابات</button>}</div>
  {!accountsReady?<p role={accountState?.status==='error'?'alert':'status'} className="muted">{accountState?.status==='error'?'الأرصدة غير متاحة حاليًا.':'جارٍ تحميل الأرصدة…'} {accountState?.status==='error'&&<button className="quiet" onClick={refresh}>إعادة المحاولة</button>}</p>:<>
   {accounts.length?<><div className="figures">{Object.keys(currencies).filter(c=>liquidAccounts.some(a=>a.currency===c)).map(c=><Figure key={c} label={'المتاح · '+c} currency={c} value={liquidAccounts.filter(a=>a.currency===c).reduce((n,a)=>n+Math.round(Number(a.balance)*100),0)/100}/>)}</div>
   <ul className="wallet-cards">{accounts.map(a=><li key={a.id}><div className="wallet-card-top"><AccountIcon name={a.name}/><bdi className="tag">{a.currency}</bdi></div><strong className="wallet-name">{a.name}{isCredit(a.name)&&' · ائتمان'}</strong><strong className={Number(a.balance)<0?'tone-out wallet-value':'wallet-value'}><bdi>{money(Number(a.balance),a.currency)}</bdi></strong></li>)}</ul></>:<p className="muted">مفيش حسابات مسجّلة لسه. أضف حساب بنكي أو الكاش.</p>}
   {tab==='accounts'&&<AccountLedgerActions key={userId} accounts={liquidAccounts} today={today} refresh={refresh} openHistory={()=>{setMonth(today.slice(0,7));setFilters(filterDefaults);navigate('history')}}/>}
   {tab==='accounts'&&<details><summary>إضافة حساب جديد</summary><p className="muted">الرصيد الافتتاحي بيتكتب مرة واحدة للحساب الجديد. بعد كده الرصيد بيتحدّث تلقائيًا مع أي دخل أو مصروف متسجل على الحساب. العمليات اللي اتحسبت قبل كده ما بتتخصمش تاني.</p>
   <form className="form" onSubmit={addAccount}><label>اسم الحساب<input name="account_name" autoComplete="off" maxLength={50} required placeholder="مثال: FAB أو DIB أو الكاش" value={accountForm.name} onChange={e=>setAccountForm({...accountForm,name:e.target.value})}/></label>
   <label>عملة الحساب<select name="account_currency" value={accountForm.currency} onChange={e=>setAccountForm({...accountForm,currency:e.target.value})}>{Object.entries(currencies).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
   <label>الرصيد الافتتاحي (مرة واحدة)<input name="opening_balance" type="number" dir="ltr" inputMode="decimal" step="0.01" min="-999999999999.99" max="999999999999.99" required value={accountForm.opening} onChange={e=>setAccountForm({...accountForm,opening:e.target.value})}/></label>
   <div className="form-actions"><button className="btn" disabled={saving}>إضافة حساب</button></div></form></details>}
  </>}
 </section>}
 {tab==='overview'&&(readiness||<div className="overview-summary"><FundingSummary currency={displayCurrency} funding={funding} personalBalance={personalBalance} status={fundingReady?.status} excluded={excluded}/><CurrencySummary currency={displayCurrency} summary={totals[displayCurrency]}/><button type="button" className="btn secondary" onClick={()=>navigate('analytics')}><UiIcon name="chart"/>عرض تحليل الشهر</button></div>)}
 {tab==='analytics'&&(readiness||<>
 <section className="panel insight analytics" aria-labelledby="analytics-heading"><div className="section-heading analytics-heading">
  <div><div className="eyebrow hero-kicker"><span aria-hidden="true"/> مؤشرات الميزانية</div><h2 id="analytics-heading">تحليل الشهر</h2><p className="muted">شوف رصيدك مع حركة الشهر والبنود اللي تستاهل المراجعة.</p></div>
  <button className="btn secondary" onClick={()=>navigate('history')}>عرض السجل</button>
 </div>
 <FundingSummary currency={displayCurrency} funding={funding} personalBalance={personalBalance} status={fundingReady?.status} excluded={excluded}/>
 <div className="analytics-grid"><CurrencyAnalytics currency={displayCurrency} analytics={analytics[displayCurrency]}/></div>
 <p className="muted analytics-definition">التحليل يستبعد الديون والعمليات المصنّفة «تحويل». السجل والملخص يعرضان العمليات كما سُجّلت. مقياس الرسم منفصل لكل عملة.</p>
 </section>
 <BudgetGuide key={displayCurrency} currency={displayCurrency} ranked={analytics[displayCurrency].categories}/>
 </>)}
 {tab==='history'&&(readiness||<section className="panel"><div className="section-heading"><div><h2>سجل العمليات</h2><p className="muted">{visible.length} من {items.length} عملية في الشهر</p></div><button className="btn" onClick={startForm}>إضافة عملية</button></div>
 <div className="filters"><label>العملة<select value={filters.currency} onChange={e=>updateFilter('currency',e.target.value)}><option value="">الكل</option>{Object.entries(currencies).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
 <label>النوع<select value={filters.kind} onChange={e=>updateFilter('kind',e.target.value)}><option value="">الكل</option>{Object.entries(kinds).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
 <label>التصنيف<select value={filters.category} onChange={e=>updateFilter('category',e.target.value)}><option value="">الكل</option>{choices.map(name=><option key={name}>{name}</option>)}</select></label>
 <label>الحساب<select value={filters.account} onChange={e=>updateFilter('account',e.target.value)}><option value="">الكل</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</select></label>
 <label>التاريخ<input type="date" value={filters.date} min={month+'-01'} max={monthBounds(month).last} onChange={e=>updateFilter('date',e.target.value)}/></label></div>
 {selectedCount>0&&<button className="quiet reset" onClick={()=>setFilters(filterDefaults)}>مسح الفلاتر</button>}
 <div className="history-export" role="group" aria-label="تصدير العمليات">
  <p className="muted">التصدير يشمل عمليات الشهر المطابقة للفلاتر الحالية.</p>
  <div><button className="btn secondary" disabled={!visible.length} onClick={()=>window.print()}>تصدير PDF</button>
  <button className="btn secondary" disabled={!visible.length} onClick={downloadExcel}>تصدير Excel</button></div>
 </div>
 {!visible.length?<div className="state"><p>{items.length?'لا توجد عمليات تطابق الفلاتر.':'لا توجد عمليات مسجلة لهذا الشهر.'}</p></div>:<div className="history-days">
 <p className="muted history-time-note">الأحدث أولًا. يظهر وقت التسجيل بتوقيت دبي لو اتسجّلت العملية في نفس يومها.</p>
 {days.map(({day,rows})=><section className="history-day" key={day}>
  <h3><time dateTime={day||undefined}>{day?dateLabel(day):'تاريخ غير متاح'}</time></h3>
  <ul className="history">{rows.map(x=>{
   const clock=recordedTime(x);
   return <li key={x.id}>
    <div className="history-main"><strong>{x.category||'بدون تصنيف'}</strong><div className="history-meta"><span className={'tag kind-'+rowKind(x)}>{kinds[rowKind(x)]||'غير مصنّف'}</span>{x.accountName&&<span className="tag"><bdi>{x.accountName}</bdi></span>}{paymentMethods[x.payment_method]&&<span className="tag">{paymentMethods[x.payment_method]}</span>}{clock?<time className="history-clock" dateTime={x.created_at} aria-label={'وقت التسجيل بتوقيت دبي '+clock.label}><bdi>{clock.label}</bdi></time>:<span className="history-clock-unknown">بدون وقت</span>}</div>{x.note&&<p className="muted">{x.note}</p>}</div>
    <strong className={'amount '+(rowKind(x)==='income'?'tone-good':rowKind(x)==='expense'?'tone-out':'')}><bdi>{rowKind(x)==='income'?'+ ':rowKind(x)==='expense'?'− ':''}{money(Number(x.amount),x.currency)}</bdi></strong>
    <button className="quiet trash" aria-label={'حذف عملية '+(x.category||'بدون تصنيف')} onClick={()=>remove(x.id)}>حذف</button>
    <div className="receipt-row"><ReceiptPanel key={userId+'/'+x.id} user={userId} transaction={x.id}/></div>
   </li>;
  })}</ul>
 </section>)}
 </div>}
 <FxHistory key={userId} userId={userId} start={monthBounds(month).start} end={monthBounds(month).end} accounts={accounts} filters={filters} revision={revision}/>
 </section>)}
 {tab==='statement'&&<BankStatement key={userId} accounts={accounts} userId={userId} today={today} revision={revision} refresh={refresh}/>}
 {tab==='add'&&<section className="panel"><div className="section-heading"><div><h2>عملية مالية جديدة</h2><p className="muted">تسجيل في الميزانية فقط، بدون تحويل أو دفع.</p></div></div>
 <form className="form" onSubmit={add}><label>نوع العملية<select value={form.kind} onChange={e=>setForm({...form,kind:e.target.value,account_id:'',payment_method:''})}>{Object.entries(kinds).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
 <label>{form.kind==='expense'&&(form.category==='تحويل'||(form.invoice_currency&&form.invoice_currency!==form.currency))?'المبلغ اللي اتخصم منك':'المبلغ'}<input type="number" dir="ltr" inputMode="decimal" min="0.01" step="0.01" required value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})}/></label>
 <label>العملة<select value={form.currency} onChange={e=>{const target=e.target.value;setForm(f=>f.kind==='expense'?choosePaymentAccount(f,{currency:target,id:''}):{...f,currency:target,account_id:''})}}>{Object.entries(currencies).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
 {form.kind==='expense'&&<ReceiptScan onApply={applyReceipt} onDateHint={date=>{receiptDateHint.current=date}}/>}
 {form.kind==='expense'&&form.invoice_currency&&form.invoice_currency!==form.currency&&<p className="muted payment-source-hint">إجمالي الفاتورة: <bdi>{form.invoice_amount} {form.invoice_currency}</bdi>. اكتب اللي اتخصم فعليًا بـ<bdi>{form.currency}</bdi> في خانة المبلغ؛ إجمالي الفاتورة هيتحفظ في التفاصيل بس.</p>}
 <AccountPicker accounts={accounts} currency={form.currency} value={form.account_id} onChange={sourceChange} expense={form.kind==='expense'}/>
 {foreignReceipt&&chosenAccount&&<section className="receipt-panel payment-details" aria-label="مراجعة رصيد الحساب">
  <strong>راجع مبلغ الخصم مع رصيد حسابك</strong>
  <label>الرصيد بعد الخصم ({form.currency})، اختياري<input type="number" dir="ltr" inputMode="decimal" step="0.01" value={form.balance_after} onChange={e=>setForm(f=>({...f,balance_after:e.target.value}))}/></label>
  <p className="muted">لو مبلغ الخصم مكتوب في إشعار البنك، استخدمه مباشرة. الرصيد اللي تدخله هنا للمراجعة، مش لتغيير رصيدك يدويًا.</p>
  <details><summary>مبلغ الخصم مش ظاهر؟ احسبه من الرصيدين</summary>
   <label>الرصيد قبل الخصم ({form.currency})<input type="number" dir="ltr" inputMode="decimal" step="0.01" value={form.balance_before} onChange={e=>setForm(f=>({...f,balance_before:e.target.value}))}/></label>
   {balanceDebit?<button type="button" className="btn secondary" onClick={()=>setForm(f=>({...f,amount:balanceDebit}))}>استخدم فرق الرصيدين: {balanceDebit} {form.currency}</button>:form.balance_before&&form.balance_after?<p>راجع الرصيدين: لازم يبقى فيه فرق خصم موجب.</p>:null}
   <p className="muted">استخدم الفرق بس لو الرصيدين لنفس الحساب ومفيش أي حركة تانية بينهم.</p>
  </details>
 </section>}
 {form.kind==='expense'&&chosenAccount&&!isCash(chosenAccount.name)&&!isCredit(chosenAccount.name)&&<details className="payment-details"><summary>تفاصيل طريقة الدفع (اختياري)</summary><label>نوع الدفع<select value={form.payment_method} onChange={e=>setForm(f=>({...f,payment_method:e.target.value}))}><option value="">مش محدد</option>{compatibleMethods.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label></details>}
 {form.kind!=='debt'&&form.account_id&&<label className="balance-checkbox"><span><input type="checkbox" name="included_in_opening" value="yes" key={form.account_id}/> الحركة دي اتحسبت بالفعل في الرصيد الافتتاحي</span></label>}
 {accountsReady&&!accountOptions.length&&<p className="muted">مفيش حساب بـ{currencies[form.currency]}. لو المبلغ اتخصم بعملة تانية، اكتب المبلغ اللي اتخصم فعلًا واختار عملته. لو دفعت كاش بنفس العملة، أضف حساب كاش بالعملة دي. <button type="button" className="quiet" onClick={()=>{setAccountForm({...accountDefaults,currency:form.currency});navigate('accounts')}}>فتح الحسابات</button></p>}
 {form.kind==='debt'&&<p className="muted">تسجيل الدين لا يغيّر رصيد الحساب. سجّل السداد كمصروف عند الدفع.</p>}
 <label>التصنيف<select value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{categories.map(x=><option key={x}>{x}</option>)}</select></label>
 {form.kind==='expense'&&form.category==='تحويل'&&<><label>المبلغ عند المستلم (اختياري)<input type="number" dir="ltr" min="0.01" step="0.01" inputMode="decimal" name="recipient_amount" value={form.recipient_amount} onChange={e=>setForm(f=>({...f,recipient_amount:e.target.value}))}/></label><label>عملة الاستلام<select name="recipient_currency" value={form.recipient_currency} onChange={e=>setForm(f=>({...f,recipient_currency:e.target.value}))}>{Object.entries(currencies).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><p className="muted payment-source-hint">مبلغ الاستلام يظهر كتفصيل، مش كدخل ولا خصم إضافي على حسابك.</p></>}
 <label>التاريخ<input type="date" name="occurred_on" value={form.occurred_on} onChange={e=>setForm({...form,occurred_on:e.target.value})} required/></label>
  <label>ملاحظة<input value={form.note} maxLength={300} onChange={e=>setForm({...form,note:e.target.value})} placeholder="وصف اختياري"/></label><div className="form-actions"><button className="btn" disabled={saving||!accountsReady||!accountOptions.length}>{saving?'جارٍ الحفظ…':'حفظ العملية'}</button><button className="btn secondary" type="button" disabled={saving} onClick={()=>navigate('history')}>إلغاء</button></div></form></section>}
 {tab==='history'&&!readiness&&visible.length>0&&<HistoryPrintReport month={month} rows={visible} filters={filters}/>}
 <footer className="muted">ميزانيتي للتخطيط والمتابعة. التطبيق لا يحرّك أي أموال.</footer>
 </main>;
}
