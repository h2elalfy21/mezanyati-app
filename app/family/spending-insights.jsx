'use client';
import {useEffect,useState} from 'react';
import {cairoDateKey,spendingInsights} from './insights.mjs';

const currency = new Intl.NumberFormat('ar-EG',{maximumFractionDigits:2});
const percent = new Intl.NumberFormat('ar-EG',{style:'percent',maximumFractionDigits:0});
const integer = new Intl.NumberFormat('ar-EG');
const monthName = new Intl.DateTimeFormat('ar-EG',{month:'long',year:'numeric',timeZone:'UTC'});
const money = cents=>currency.format(cents/100);

export function SpendingInsights({rows,month,memberView}) {
 const [today,setToday] = useState('');
 useEffect(()=>{
  const update = ()=>setToday(cairoDateKey());
  update();
  const id = window.setInterval(update,60000);
  window.addEventListener('focus',update);
  return ()=>{window.clearInterval(id);window.removeEventListener('focus',update);};
 },[]);
 if(!today) return null;
 const data = spendingInsights(rows,month,today);
 const label = monthName.format(new Date(data.target+'-01T12:00:00Z'));
 const change = data.increased;
 return <section className="ledger-insights" aria-labelledby="ledger-insights-title">
  <header><h3 id="ledger-insights-title">{memberView?'مصروفك بيروح فين؟':'المصروف بيروح فين؟'}</h3>
   <p>{label}{data.isCurrent?' · لحد النهارده':''}</p>
  </header>
  {data.expense>0?<>
   <p className="ledger-insights-total">إجمالي المصروف المسجّل <strong><bdi>{money(data.expense)}</bdi> ج.م.</strong></p>
   <ul>{data.categories.map(g=><li key={g.category}>
    <div><strong>{g.label}</strong><span><bdi>{money(g.value)}</bdi> ج.م. <small>· {percent.format(g.share)}</small></span></div>
    <div className="ledger-insight-track" aria-hidden="true"><span style={{width:(g.share*100)+'%'}}/></div>
   </li>)}</ul>
   {change!==null&&Math.abs(change)>=0.01&&<p className="ledger-insights-comparison">الصرف المسجّل {change>0?'أعلى':'أقل'} بـ{percent.format(Math.abs(change))} من نفس الفترة من الشهر اللي فات.</p>}
   {data.warning&&<aside className="ledger-insights-warning">
    <strong>{data.warning==='fast'?'المصروف ماشي بسرعة':'الصرف زاد والشهر لسه في أوله'}</strong>
    <p>{data.warning==='fast'?'اتصرف '+percent.format(data.shareSpent)+' من المصروف اللي اتسجّل الشهر ده.':'الصرف أعلى من نفس الفترة الشهر اللي فات، حتى لو المصروف الشهري لسه ما اتسجّلش كامل.'} باقي {integer.format(data.daysLeft)} يوم في الشهر.</p>
    {memberView&&<p>خلّي للكماليات سقف الأسبوع ده. حتى حامد مش عنده زرار «اشحن المصروف» 😄</p>}
   </aside>}
  </>:<p className="ledger-empty">مفيش مصروفات بالجنيه متسجّلة للفترة دي لسه.</p>}
 </section>;
}
