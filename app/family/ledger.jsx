'use client';
import {useState} from 'react';
import {kindNames, minor, periodRows, summarize, workbook} from './report.mjs';

const currencyNames={EGP:'جنيه مصري',AED:'درهم إماراتي',SAR:'ريال سعودي',USD:'دولار أمريكي'};
const currencyName=code=>currencyNames[code]||code;
const money=cents=>new Intl.NumberFormat('ar-EG',{maximumFractionDigits:2}).format(cents/100);
const dateText=(key,options)=>new Intl.DateTimeFormat('ar-EG',{timeZone:'UTC',...options}).format(new Date(key+'T12:00:00Z'));
const dateLabel=date=>dateText(date,{day:'numeric',month:'long',year:'numeric'});
const monthLabel=month=>dateText(month+'-01',{month:'long',year:'numeric'});
const amount=r=>(r.kind==='expense'?'−':'+')+money(minor(r.amount));

export function Ledger({space,rows,onReceipt,busy,children}){
 const [month,setMonth]=useState(''),[kind,setKind]=useState('');
 const months=[...new Set(rows.map(r=>r.occurred_on.slice(0,7)))].sort().reverse();
 const period=month?monthLabel(month):'كل الفترات';
 const scope=periodRows(rows,month),shown=kind?scope.filter(r=>r.kind===kind):scope;
 const totals=summarize(scope),exportTotals=summarize(shown),reportFilter=kind?kindNames[kind]:'كل الحركات';
 function excel(){
  const url=URL.createObjectURL(workbook(space.label,period+' · '+reportFilter,shown));
  const element=document.createElement('a');element.href=url;element.download='mezanyati-family-'+(month||'all')+'.xlsx';document.body.appendChild(element);element.click();element.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 return <>
  <div className="ledger-screen">
   <div className="ledger-heading"><div><p className="ledger-overline">الحساب المختار</p><h2>{space.label}</h2></div><label>الفترة<select value={month} onChange={e=>setMonth(e.target.value)}><option value="">كل الفترات</option>{months.map(m=><option value={m} key={m}>{monthLabel(m)}</option>)}</select></label></div>
   {totals.map(([code,v])=><div className="ledger-metrics" key={code}>
    <div className="ledger-metric ledger-allowance"><span>＋ المدخول</span><strong>{money(v.allowance)}</strong><small>{currencyName(code)}</small></div>
    <div className="ledger-metric ledger-expense"><span>− المصروف</span><strong>{money(v.expense)}</strong><small>{currencyName(code)}</small></div>
    <div className="ledger-metric"><span>{month?'صافي الفترة':'المتبقي'}</span><strong>{money(v.allowance-v.expense)}</strong><small>{currencyName(code)}</small></div>
   </div>)}
   {children}
   <div className="ledger-history-heading"><div><h3>سجل الحركات</h3><p>عدد الحركات: {shown.length.toLocaleString('ar-EG')} · {period}</p></div><label>نوع الحركة<select value={kind} onChange={e=>setKind(e.target.value)}><option value="">الكل</option><option value="allowance">مدخول</option><option value="expense">مصروف</option></select></label></div>
   <div className="ledger-exports" aria-label="تصدير الحركات المعروضة">
     <button type="button" className="ledger-secondary" onClick={()=>window.print()} disabled={!shown.length||busy}>تصدير PDF</button>
     <button type="button" className="ledger-secondary" onClick={excel} disabled={!shown.length||busy}>تصدير Excel</button>
   </div>
   {shown.length?<ol className="ledger-rows">{shown.map(r=><li key={r.id} className={'ledger-'+r.kind}>
    <span className="ledger-sign" aria-hidden="true">{r.kind==='expense'?'−':'＋'}</span>
    <div className="ledger-row-description"><strong>{r.description}</strong><small>{kindNames[r.kind]} · {dateLabel(r.occurred_on)}</small>{r.receipt_type&&<button type="button" className="ledger-receipt" disabled={busy} onClick={()=>onReceipt(r.id)}>عرض الفاتورة</button>}</div>
    <div className="ledger-row-amount"><bdi>{amount(r)}</bdi><small>{currencyName(r.currency)}</small></div>
   </li>)}</ol>:<p className="ledger-empty">مفيش حركات مطابقة للفترة والنوع اللي اخترتهم.</p>}
  </div>
  {shown.length>0&&<article className="family-print-report" dir="rtl">
   <header><h1>ميزانيتي | مصروف العيلة</h1><p>الحساب: {space.label} · الفترة: {period} · {reportFilter}</p>
   {exportTotals.map(([code,v])=><p key={code}>{currencyName(code)}: مدخول {money(v.allowance)} · مصروف {money(v.expense)} · صافي التقرير {money(v.allowance-v.expense)}</p>)}</header>
   <table><thead><tr><th>التاريخ</th><th>النوع</th><th>البيان</th><th>المبلغ</th><th>العملة</th><th>فاتورة</th></tr></thead><tbody>{shown.map(r=><tr key={r.id}><td>{dateLabel(r.occurred_on)}</td><td>{kindNames[r.kind]}</td><td>{r.description}</td><td><bdi>{amount(r)}</bdi></td><td>{r.currency}</td><td>{r.receipt_type?'مرفقة':'—'}</td></tr>)}</tbody></table>
  </article>}
 </>;
}
