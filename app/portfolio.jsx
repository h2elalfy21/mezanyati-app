'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {supabase} from '../lib/supabase';

const states={commitment:{planned:'مبدئي',confirmed:'مؤكد / مطلوب',settled:'تم الدفع'},investment:{planned:'مخطط للشراء',owned:'تم الشراء'}};
const initial={id:null,title:'',amount:'',currency:'AED',status:'planned',target_on:'',note:''};
const format=(amount,currency)=>new Intl.NumberFormat('ar-AE',{style:'currency',currency}).format(amount);

export function Portfolio({userId,kind,currencies}){
 const isCommitment=kind==='commitment', heading=isCommitment?'الالتزامات':'الاستثمارات';
 const [form,setForm]=useState(initial),[rows,setRows]=useState(null),[failed,setFailed]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState(null);
 const pending=useRef(false);
 const read=useCallback(async(signal)=>{
   let query=supabase.from('budget_portfolio').select('*').eq('user_id',userId).eq('kind',kind).order('created_at');
   if(signal)query=query.abortSignal(signal);
   const {data,error}=await query;
   if(signal?.aborted)return;
   setFailed(Boolean(error));setRows(error?null:data);
 },[kind,userId]);
 useEffect(()=>{const ctrl=new AbortController();read(ctrl.signal);return ()=>ctrl.abort()},[read]);
 const patch=(key,val)=>setForm(f=>({...f,[key]:val}));
 async function save(event){
   event.preventDefault();if(pending.current||rows===null)return;
   const values=new FormData(event.currentTarget), title=String(values.get('title')).trim(), amount=values.get('amount');
   if(!title||(!amount&&form.status!=='planned')){setNotice({error:true,text:'اكتب اسم البند والمبلغ.'});return}
   const record={user_id:userId,kind,title,amount:amount?Number(amount):null,currency:form.currency,status:form.status,target_on:values.get('target_on')||null,note:String(values.get('note')).trim()};
   pending.current=true;setBusy(true);setNotice(null);
   try {
    const table=supabase.from('budget_portfolio');
    const {error}=await (form.id?table.update(record).eq('id',form.id).eq('user_id',userId):table.insert(record)).select('id').single();
    if(error)throw error;
    setForm(initial);await read();setNotice({text:'اتحفظ البند. رصيد الحسابات ما اتغيرش.'});
   } catch {setNotice({error:true,text:'البند ما اتحفظش. جرّب مرة تانية.'});}
   finally{pending.current=false;setBusy(false)}
 }
 const totals={};
 for(const row of rows??[])if(row.status===(isCommitment?'confirmed':'owned')&&row.amount!==null)totals[row.currency]=(totals[row.currency]??0)+Number(row.amount);
 return <section className="panel" aria-labelledby="portfolio-heading">
   <div className="section-heading"><div><h2 id="portfolio-heading">{heading}</h2><p className="muted">{isCommitment?'تابع اللي عليك واللي لسه مبدئي. المبدئي ما بيتحسبش ضمن المطلوب.':'فرّق بين اللي ناوي تشتريه واللي اشتريته فعلاً. الإجمالي بتكلفة الشراء مش بسعر السوق.'}</p></div></div>
   {failed?<p role="alert">تعذّر تحميل البنود. <button className="btn secondary" onClick={()=>read()}>حاول تاني</button></p>:rows===null?<p role="status">جارٍ تحميل البنود…</p>:<>
   <p><strong>{isCommitment?'المطلوب المؤكد: ':'تكلفة الأصول المملوكة: '}</strong>{Object.keys(totals).length?Object.entries(totals).map(([currency,total])=>format(total,currency)).join(' / '):'لا يوجد'}</p>
   {rows.length?<ul className="portfolio-items">{rows.map(row=><li key={row.id} className="portfolio-item"><div><strong>{row.title}</strong><div>{row.amount===null?'المبلغ لسه مش محدد':format(row.amount,row.currency)} · {states[kind][row.status]}</div>{row.target_on&&<div className="muted">الموعد: <bdi>{row.target_on}</bdi></div>}{row.note&&<div className="muted">{row.note}</div>}</div><button className="btn secondary" disabled={busy} aria-label={'تعديل '+row.title} onClick={()=>{setForm({...row,amount:row.amount??'',target_on:row.target_on??'',note:row.note??''});setNotice(null)}}>تعديل</button></li>)}</ul>:<p className="muted">لسه مفيش بنود هنا.</p>}
   <h3>{form.id?'تعديل بند':'إضافة بند'}</h3>
   <form className="form" onSubmit={save}>
   <label>اسم البند<input name="title" maxLength={100} value={form.title} onChange={e=>patch('title',e.target.value)} required/></label>
   <label>الحالة<select value={form.status} onChange={e=>patch('status',e.target.value)}>{Object.entries(states[kind]).map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></label>
   <label>{form.status==='planned'?'المبلغ التقديري (اختياري)':'المبلغ'}<input name="amount" type="number" dir="ltr" inputMode="decimal" min="0.01" max="9999999999.99" step="0.01" value={form.amount} onChange={e=>patch('amount',e.target.value)} required={form.status!=='planned'}/></label>
   <label>العملة<select value={form.currency} onChange={e=>patch('currency',e.target.value)}>{Object.entries(currencies).map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></label>
   <label>الموعد (اختياري)<input type="date" name="target_on" value={form.target_on} onChange={e=>patch('target_on',e.target.value)}/></label>
   <label>ملاحظة<input name="note" maxLength={300} value={form.note} onChange={e=>patch('note',e.target.value)}/></label>
   <div className="form-actions"><button className="btn" disabled={busy}>{busy?'جارٍ الحفظ…':'حفظ البند'}</button>{form.id&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>setForm(initial)}>إلغاء التعديل</button>}</div>
   </form>
   {notice&&<p role={notice.error?'alert':'status'} className={'notice '+(notice.error?'notice-error':'')}>{notice.text}</p>}
   </>}
 </section>
}
