'use client';
import {useState} from 'react';
import {entryDetails,expenseCategories,legacyCategory} from './categories.mjs';
import {kindNames, minor, periodRows, summarize, workbook} from './report.mjs';

import {SpendingInsights} from './spending-insights';
import {PurchaseThread} from './purchase-thread';
import {BudgetCoach} from '../budget-coach.jsx';
import {cairoDateKey} from './insights.mjs';

const currencyNames={EGP:'جنيه مصري',AED:'درهم إماراتي',SAR:'ريال سعودي',USD:'دولار أمريكي'};
const currencyName=code=>currencyNames[code]||code;
const money=cents=>new Intl.NumberFormat('ar-EG',{maximumFractionDigits:2}).format(cents/100);
const dateText=(key,options)=>new Intl.DateTimeFormat('ar-EG',{timeZone:'UTC',...options}).format(new Date(key+'T12:00:00Z'));
const dateLabel=date=>dateText(date,{day:'numeric',month:'long',year:'numeric'});
const monthLabel=month=>dateText(month+'-01',{month:'long',year:'numeric'});
const amount=r=>(r.kind==='expense'?'−':'+')+money(minor(r.amount));

export function Ledger({space,rows,onReceipt,busy,children,memberView=false,purchaseOwner=false,viewerId}){
 const coachToday=cairoDateKey();
 const [thread,setThread]=useState('');
 const [month,setMonth]=useState(''),[kind,setKind]=useState(''),[category,setCategory]=useState('');
 const months=[...new Set(rows.map(r=>r.occurred_on.slice(0,7)))].sort().reverse();
 const period=month?monthLabel(month):'كل الفترات';
 const scope=periodRows(rows,month);
 const shown=scope.filter(r=>(!kind||r.kind===kind)&&(!category||entryDetails(r).category===category));
 const totals=summarize(scope),exportTotals=summarize(shown);
 const categoryLabel=category===legacyCategory?'غير مصنّف':expenseCategories[category];
 const reportFilter=[kind?kindNames[kind]:'كل الحركات',categoryLabel].filter(Boolean).join(' · ');
 function excel(){
  const url=URL.createObjectURL(workbook(space.label,period+' · '+reportFilter,shown));
  const element=document.createElement('a');element.href=url;element.download='mezanyati-family-'+(month||'all')+'.xlsx';document.body.appendChild(element);element.click();element.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 return <>
  <div className="ledger-screen">
   <div className="ledger-heading"><div><p className="ledger-overline">{memberView?'مصروف بالجنيه المصري':'الحساب المختار'}</p><h2>{memberView?'ملخّص مصروفك':space.label}</h2></div><label>الفترة<select value={month} onChange={e=>setMonth(e.target.value)}><option value="">كل الفترات</option>{months.map(m=><option value={m} key={m}>{monthLabel(m)}</option>)}</select></label></div>
   {totals.map(([code,v])=><div className="ledger-metrics" key={code}>
    {memberView&&<div className="ledger-metric ledger-member-balance"><div><span>{month?'صافي الفترة':'المتبقي من المصروف'}</span><strong><bdi>{money(v.allowance-v.expense)}</bdi></strong><small>{currencyName(code)}</small></div><svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h15a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7l14-4v4M21 11h-6a2 2 0 0 0 0 4h6"/></svg></div>}
    <div className="ledger-metric ledger-allowance"><span>＋ المدخول</span><strong>{money(v.allowance)}</strong><small>{currencyName(code)}</small></div>
    <div className="ledger-metric ledger-expense"><span>− المصروف</span><strong>{money(v.expense)}</strong><small>{currencyName(code)}</small></div>
    {!memberView&&<div className="ledger-metric"><span>{month?'صافي الفترة':'المتبقي'}</span><strong>{money(v.allowance-v.expense)}</strong><small>{currencyName(code)}</small></div>}
   </div>)}
   <BudgetCoach scope="family" userId={viewerId} space={space} rows={rows} month={month||coachToday.slice(0,7)} currency="EGP" today={coachToday}/>
   <SpendingInsights rows={rows} month={month} memberView={memberView}/>
   {children}
   <div className="ledger-history-heading"><div><h3>{memberView?'آخر الحركات':'سجل الحركات'}</h3><p>عدد الحركات: {shown.length.toLocaleString('ar-EG')} · {period}</p></div><label>نوع الحركة<select value={kind} onChange={e=>{setKind(e.target.value);if(e.target.value==='allowance')setCategory('');}}><option value="">الكل</option><option value="allowance">مدخول</option><option value="expense">مصروف</option></select></label></div>
   {kind!=='allowance'&&<label className="ledger-category-filter">بند المصروف<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">كل البنود</option>{Object.entries(expenseCategories).map(([value,label])=><option key={value} value={value}>{label}</option>)}<option value={legacyCategory}>غير مصنّف</option></select></label>}
   <div className="ledger-exports" aria-label="تصدير الحركات المعروضة">
     <button type="button" className="ledger-secondary" onClick={()=>window.print()} disabled={!shown.length||busy}>تصدير PDF</button>
     <button type="button" className="ledger-secondary" onClick={excel} disabled={!shown.length||busy}>تصدير Excel</button>
   </div>
   {shown.length?<ol className="ledger-rows">{shown.map(r=>{const d=entryDetails(r);return <li key={r.id} className={'ledger-'+r.kind}>
    <span className="ledger-sign" aria-hidden="true">{r.kind==='expense'?'−':'＋'}</span>
    <div className="ledger-row-description"><strong>{d.note}</strong><small>{r.kind==='expense'?d.label:kindNames[r.kind]} · {dateLabel(r.occurred_on)}</small>{r.receipt_type&&<button type="button" className="ledger-receipt" disabled={busy} onClick={()=>onReceipt(r.id)}>عرض الفاتورة</button>}</div>
    <div className="ledger-row-amount"><bdi>{amount(r)}</bdi><small>{currencyName(r.currency)}</small></div>
    {r.kind==='expense'&&!r.transfer_recorded&&<>
     <button type="button" className="ledger-secondary purchase-open" aria-expanded={thread===r.id} aria-label={'شات المصروف: '+d.note} onClick={()=>setThread(current=>current===r.id?'':r.id)}> {purchaseOwner?'راجع وعلّق':'شات المصروف'}</button>
     {thread===r.id&&<PurchaseThread key={r.id} row={r} rows={rows} owner={purchaseOwner} writable={!space.revoked_at} onClose={()=>setThread('')}/>}
    </>}
   </li>})}</ol>:<p className="ledger-empty">مفيش حركات مطابقة للفترة والنوع اللي اخترتهم.</p>}
  </div>
  {shown.length>0&&<article className="family-print-report" dir="rtl">
   <header><h1>ميزانيتي | مصروف العيلة</h1><p>الحساب: {space.label} · الفترة: {period} · {reportFilter}</p>
   {exportTotals.map(([code,v])=><p key={code}>{currencyName(code)}: مدخول {money(v.allowance)} · مصروف {money(v.expense)} · صافي التقرير {money(v.allowance-v.expense)}</p>)}</header>
   <table><thead><tr><th>التاريخ</th><th>النوع</th><th>البند</th><th>البيان</th><th>المبلغ</th><th>العملة</th><th>فاتورة</th></tr></thead><tbody>{shown.map(r=><tr key={r.id}><td>{dateLabel(r.occurred_on)}</td><td>{kindNames[r.kind]}</td><td>{entryDetails(r).label}</td><td>{entryDetails(r).note}</td><td><bdi>{amount(r)}</bdi></td><td>{r.currency}</td><td>{r.receipt_type?'مرفقة':'—'}</td></tr>)}</tbody></table>
  </article>}
 </>;
}
