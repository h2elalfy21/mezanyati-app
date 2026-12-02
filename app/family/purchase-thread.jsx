'use client';
import {useEffect,useRef,useState} from 'react';
import {supabase} from '../../lib/supabase';
import {channelNames,paymentNames,reviewPurchase,reviewRequest} from './purchase-review.mjs';

const projection='id,author_side,body,created_at';
const pageSize=30;
const money=new Intl.NumberFormat('ar-EG',{maximumFractionDigits:2});
const timestamp=new Intl.DateTimeFormat('ar-EG',{dateStyle:'medium',timeStyle:'short'});
const day=new Intl.DateTimeFormat('ar-EG',{dateStyle:'medium',timeZone:'UTC'});
const notInstalled=error=>['42P01','PGRST205'].includes(error?.code);
function read(entryId,older){
 let query=supabase.from('family_purchase_comments').select(projection).eq('entry_id',entryId)
  .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(pageSize+1);
 if(older)query=query.or('created_at.lt.'+older.created_at+',and(created_at.eq.'+older.created_at+',id.lt.'+older.id+')');
 return query;
}
function merged(previous,incoming){
 return [...new Map([...previous,...incoming].map(c=>[c.id,c])).values()]
  .sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id));
}

export function PurchaseDetailFields(){
 return <details className="purchase-fields">
  <summary>طريقة الشراء والدفع (اختياري)</summary>
  <label>المحل أو التطبيق<input name="purchase_merchant" maxLength={100} placeholder="اسم المحل فقط، من غير بيانات شخصية"/></label>
  <div className="family-grid">
   <label>طريقة الشراء<select name="purchase_channel" defaultValue=""><option value="">غير مسجّلة</option>{Object.entries(channelNames).map(([code,label])=><option key={code} value={code}>{label}</option>)}</select></label>
   <label>طريقة الدفع<select name="purchase_payment" defaultValue=""><option value="">غير مسجّلة</option>{Object.entries(paymentNames).map(([code,label])=><option key={code} value={code}>{label}</option>)}</select></label>
  </div>
 </details>;
}

export function PurchaseThread({row,rows,owner,writable,onClose}){
 const id=row.id,side=owner?'owner':'member';
 const active=useRef(false),pending=useRef(null),submitting=useRef(false),initial=useRef(false);
 const [comments,setComments]=useState([]),[older,setOlder]=useState(null),[state,setState]=useState('loading');
 const [draft,setDraft]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[loadingOlder,setLoadingOlder]=useState(false);
 const [showShare,setShowShare]=useState(false);
 const review=owner?reviewPurchase(row,rows):null;
 const details=[row.purchase_merchant,channelNames[row.purchase_channel],paymentNames[row.purchase_payment]].filter(Boolean);
 async function refresh(){
  try{
   const result=await read(id);
   if(!active.current)return;
   if(result.error){
    if(notInstalled(result.error)){setState('unavailable');setComments([]);}
    else if(!initial.current)setState('error');
    return;
   }
   const page=result.data.slice(0,pageSize);
   if(!initial.current){
    setOlder(result.data.length>pageSize?page.at(-1):null);
    initial.current=true;
   }
   setComments(previous=>merged(previous,page));setState('ready');
  }catch{if(active.current&&!initial.current)setState('error');}
 }
 useEffect(()=>{
  active.current=true;
  void refresh();
  const focus=()=>{if(document.visibilityState==='visible')void refresh()};
  const interval=window.setInterval(focus,15000);
  window.addEventListener('focus',focus);
  return ()=>{active.current=false;window.clearInterval(interval);window.removeEventListener('focus',focus)};
 },[id]);

 async function loadOlder(){
  if(!older||loadingOlder)return;
  setLoadingOlder(true);
  try{
   const {data,error}=await read(id,older);
   if(error)throw error;
   if(!active.current)return;
   const page=data.slice(0,pageSize);
   setComments(previous=>merged(previous,page));
   setOlder(data.length>pageSize?page.at(-1):null);
  }catch{if(active.current)setMessage('التعليقات الأقدم ما اتحمّلتش. جرّب تاني.');}
  finally{if(active.current)setLoadingOlder(false);}
 }
 async function send(e){
  e.preventDefault();
  const body=draft.trim();
  if(!writable||state!=='ready'||submitting.current||!body||body.length>1200)return;
  if(pending.current?.body!==body)pending.current={id:crypto.randomUUID(),body};
  const request=pending.current;
  submitting.current=true;setBusy(true);setMessage('');
  try{
   let {data,error}=await supabase.from('family_purchase_comments').insert({...request,entry_id:id,author_side:side}).select(projection).single();
   if(error?.code==='23505')({data,error}=await supabase.from('family_purchase_comments').select(projection).eq('id',request.id).eq('entry_id',id).single());
   if(error||data?.body!==body||data.author_side!==side)throw error||Error('Comment not confirmed');
   if(!active.current)return;
   setComments(previous=>merged(previous,[data]));
   setDraft('');pending.current=null;setMessage('التعليق اتحفظ.');
  }catch{if(active.current)setMessage('التعليق ما اتأكدش. راجع حالة المشاركة أو جرّب تاني.');}
  finally{submitting.current=false;if(active.current)setBusy(false);}
 }
 return <section className="purchase-thread" aria-label="شات المصروف">
  <div className="purchase-thread-heading"><div><h4>شات المصروف</h4><p>محادثة خاصة بين صاحبة السجل وصاحب الدعوة.</p></div><button type="button" className="ledger-secondary" onClick={onClose}>إغلاق</button></div>
  <dl className="purchase-details">
   <div><dt>المحل</dt><dd>{row.purchase_merchant||'غير مسجّل'}</dd></div>
   <div><dt>طريقة الشراء</dt><dd>{channelNames[row.purchase_channel]||'غير مسجّلة'}</dd></div>
   <div><dt>طريقة الدفع</dt><dd>{paymentNames[row.purchase_payment]||'غير مسجّلة'}</dd></div>
  </dl>
  {review&&<div className="purchase-coach">
   <h5>مراجعة وبديل أوفر</h5>
   {review.option?<p>فيه شراء أقدم بنفس البيان: <bdi>{money.format(review.option.amount/100)} {row.currency}</bdi> يوم {day.format(new Date(review.option.date+'T12:00:00Z'))}{review.option.merchant?' من '+review.option.merchant:''}. الفرق <bdi>{money.format(review.option.difference/100)} {row.currency}</bdi>. ده سعر سابق، مش عرض حالي. اتأكد إن الكمية والمواصفات واحدة.</p>:<p>مفيش شراء سابق مطابق وأوفر في السجل ده.</p>}
   <p>{review.categoryTip}</p>{review.methodTip&&<p>{review.methodTip}</p>}
   {!details.length&&<p>لو عايز مقارنة أدق، اسأل في الشات عن المحل والكمية وطريقة الشراء.</p>}
   <button type="button" className="ledger-secondary" aria-expanded={showShare} onClick={()=>setShowShare(x=>!x)}>طلب مراجعة من مافريك</button>
   {showShare&&<div className="purchase-share"><p>ده نص جاهز تقدر تنسخه وتبعته بنفسك؛ مفيش بيانات بتتبعت تلقائيًا. عدّل أي تفاصيل خاصة قبل المشاركة.</p><textarea readOnly rows={5} aria-label="نص طلب المراجعة" value={reviewRequest(row)}/><button type="button" className="ledger-secondary" onClick={async()=>{try{await navigator.clipboard.writeText(reviewRequest(row));setMessage('نص المراجعة اتنسخ.');}catch{setMessage('انسخ نص المراجعة من الخانة.');}}}>نسخ طلب مراجعة لمافريك</button></div>}
  </div>}
  {state==='loading'&&<p>جاري تحميل التعليقات…</p>}
  {state==='unavailable'&&<p>الشات لسه مش متفعّل. تفاصيل المصروف والمراجعة تفضل متاحة.</p>}
  {state==='error'&&<p>التعليقات ما اتحمّلتش. <button type="button" className="ledger-secondary" onClick={refresh}>جرّب تاني</button></p>}
  {state==='ready'&&<>
   {older&&<button type="button" className="ledger-secondary" disabled={loadingOlder} onClick={loadOlder}>عرض تعليقات أقدم</button>}
   {comments.length?<ol className="purchase-comments">{comments.map(c=><li key={c.id} className={c.author_side===side?'purchase-comment-own':''}><small><strong>{c.author_side===side?'أنت':c.author_side==='owner'?'صاحب الدعوة':'صاحبة السجل'}</strong> · <time dateTime={c.created_at}>{timestamp.format(new Date(c.created_at))}</time></small><p>{c.body}</p></li>)}</ol>:<p>لسه مفيش تعليقات على المصروف ده.</p>}
   {writable?<form onSubmit={send}>
    <label>تعليقك<textarea value={draft} onChange={e=>setDraft(e.target.value)} disabled={busy} rows={3} maxLength={1200} required placeholder="اسأل عن المشتريات أو اكتب اقتراح…" /></label>
    <button disabled={busy||!draft.trim()}>{busy?'جاري الحفظ…':'إرسال التعليق'}</button>
   </form>:<p>المشاركة متوقفة؛ التعليقات القديمة للقراءة فقط.</p>}
  </>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
