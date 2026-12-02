'use client';
import {useEffect,useRef,useState} from 'react';
import {supabase} from '../lib/supabase';
import {analyzeStatement,bankTitle,isStatementDate,lineDefault,markContestedMatches,nearbyStatementDays,parseStatementSuggestions,statementMoney} from '../lib/bank-statement.mjs';

const money=(amount,currency)=>new Intl.NumberFormat('ar-AE',{style:'currency',currency,maximumFractionDigits:2}).format(Number(amount));
const dates=value=>value?new Intl.DateTimeFormat('ar-AE',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z')):'';
const icons={matched:'✓',different:'↔',missing:'+',ambiguous:'؟',near:'؟',neutral:'↔'};
const labels={matched:'مطابق',different:'مبلغ مختلف',missing:'ناقص',ambiguous:'اختار الحركة',near:'راجع حركة قريبة',neutral:'تحويل داخلي'};
const directionLabels={expense:'مصروف',income:'مدخول',transfer:'تحويل داخلي'};
const imageTypes=['image/png','image/jpeg','image/webp'];
const unavailable=e=>['PGRST202','PGRST205','42883'].includes(e?.code);

function Direction({direction,amount,currency}){
 return <span className={'statement-direction statement-'+direction}><span>{directionLabels[direction]}</span><bdi>{direction==='income'?'+ ':direction==='expense'?'− ':''}{money(amount,currency)}</bdi></span>;
}
function ReviewRow({line,order,onEdit,currency,today,disabled}){
 const change=(key,value)=>onEdit({...line,[key]:value,reviewed:key==='reviewed'?value:false});
 return <fieldset className="statement-edit-row" disabled={disabled}>
   <legend>السطر {order+1}{line.fromOcr?' من الصورة':''}</legend>
   <label>وصف الحركة<input type="text" value={line.title} maxLength={120} onChange={e=>change('title',e.target.value)} placeholder="مثال: تذكرة قطار"/></label>
   <div className="statement-fields">
    <label>التاريخ<input type="date" aria-label={'تاريخ السطر '+(order+1)} max={today} value={line.date} onChange={e=>change('date',e.target.value)}/></label>
    <label>نوع الحركة<select value={line.direction} aria-label={'نوع السطر '+(order+1)} onChange={e=>change('direction',e.target.value)}>{Object.entries(directionLabels).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>
   </div>
   <label>المبلغ بعملة الحساب ({currency||'—'})<input dir="ltr" inputMode="decimal" aria-label={'مبلغ السطر '+(order+1)} maxLength={24} value={line.amount} onChange={e=>change('amount',e.target.value)}/></label>
   {line.currency&&line.currency!==currency&&<p role="alert">العملة الظاهرة في الصورة {line.currency} مش {currency}. اختار الحساب الصح أو صحّح القيم بعد الرجوع للكشف.</p>}
   <label className="statement-check"><input type="checkbox" checked={line.reviewed} onChange={e=>change('reviewed',e.target.checked)}/> راجعت الوصف والتاريخ والمبلغ والاتجاه مع الكشف</label>
 </fieldset>;
}

export function BankStatement({accounts,userId,today,revision,refresh}){
 const [accountId,setAccountId]=useState('');
 const [statementDate,setStatementDate]=useState(''),[statementBalance,setStatementBalance]=useState('');
 const [source,setSource]=useState(null),[status,setStatus]=useState(''),[summary,setSummary]=useState(null);
 const [lines,setLines]=useState([]),[comparison,setComparison]=useState(null),[chosen,setChosen]=useState({});
 const [confirm,setConfirm]=useState(null),[working,setWorking]=useState(''),[posted,setPosted]=useState({});
 const [notice,setNotice]=useState(null);
 const job=useRef(0),workerRef=useRef(null),saveAttempt=useRef(null),network=useRef(null),saveInProgress=useRef(false);
 useEffect(()=>()=>{job.current++;network.current?.abort();void workerRef.current?.terminate().catch(()=>{});},[]);
 const account=accounts.find(a=>a.id===accountId);
 const current=summary?.key===[accountId,statementDate,revision].join('/')?summary:null;
 const verifiedClose=statementMoney(statementBalance,true);
 const gap=current?.row?.as_of_ledger==null||verifiedClose===null?null:
   (Math.round(Number(verifiedClose)*100)-Math.round(Number(current.row.as_of_ledger)*100))/100;
 useEffect(()=>{
  if(!accountId)return;
  const cancel=new AbortController();
  const key=[accountId,statementDate,revision].join('/');
  (async()=>{
   try{
    const {data,error}=await supabase.rpc('budget_statement_summary',{p_account:accountId,p_closing_date:statementDate&&statementDate<today&&isStatementDate(statementDate)?statementDate:null}).abortSignal(cancel.signal);
    if(!cancel.signal.aborted)setSummary({key,row:data?.[0]??null,notReady:unavailable(error),error:!!error});
   }catch{if(!cancel.signal.aborted)setSummary({key,error:true});}
  })();
  return ()=>cancel.abort();
 },[accountId,statementDate,revision,today]);
 function changeAccount(id){
  job.current++;network.current?.abort();void workerRef.current?.terminate().catch(()=>{});workerRef.current=null;
  setWorking('');setAccountId(id);setStatementDate('');setStatementBalance('');setSource(null);setLines([]);setStatus('');
  setComparison(null);setChosen({});setConfirm(null);setPosted({});setNotice(null);
 }
 async function selectFile(event){
  const file=event.target.files?.[0];event.target.value='';
  if(!file||!account)return;
  if(!imageTypes.includes(file.type)||file.size<1||file.size>8*1024*1024){setStatus('اختار صورة PNG أو JPG أو WebP لحد ٨ ميغابايت.');return;}
  const currentJob=++job.current;
  await workerRef.current?.terminate().catch(()=>{});
  if(currentJob!==job.current)return;
  setStatus('جارٍ قراءة الصورة على جهازك…');setWorking('ocr');
  setSource(null);setLines([]);setComparison(null);setChosen({});setConfirm(null);setPosted({});setNotice(null);
  let worker,bitmap,canvas;
  try{
   const {createWorker}=await import('tesseract.js');
   if(currentJob!==job.current)return;
   const host=window.location.origin+'/receipt-ocr';
   worker=await createWorker(['ara','eng'],1,{workerPath:host+'/worker.min.js',corePath:host+'/core',langPath:host+'/lang',workerBlobURL:false,cacheMethod:'none'});
   if(currentJob!==job.current)return;
   workerRef.current=worker;
   let input=file;
   if(typeof createImageBitmap==='function'){
    bitmap=await createImageBitmap(file);
    const scale=Math.min(1,2100/Math.max(bitmap.width,bitmap.height));
    if(scale<1){
     canvas=document.createElement('canvas');
     canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
     const ctx=canvas.getContext('2d');
     if(ctx){ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);input=canvas;}
    }
   }
   if(currentJob!==job.current)return;
   const {data}=await worker.recognize(input);
   if(currentJob!==job.current)return;
   const found=data?.confidence>=65?parseStatementSuggestions(data.text):[];
   setSource('image');setLines(found.map((line,i)=>({...line,id:'ocr:'+currentJob+':'+i})));
   setStatus(found.length?'دي اقتراحات للسطور اللي اتقرأت. اتأكد منها مع الصورة؛ ممكن الصورة تحتوي حركات ما اتقرأتش.':'السطور ما اتقرأتش بوضوح كفاية. اكتب كل حركة واضحة بنفسك أو جرّب صورة أوضح.');
  }catch{if(currentJob===job.current){setSource('image');setStatus('تعذّرت قراءة الصورة محليًا. تقدر تدخل بيانات الحركة بنفسك.');}}
  finally{bitmap?.close();if(canvas){canvas.width=1;canvas.height=1;}if(workerRef.current===worker)workerRef.current=null;await worker?.terminate().catch(()=>{});if(currentJob===job.current)setWorking('');}
 }
 function appendLine(){setLines(old=>[...old,{...lineDefault(),id:crypto.randomUUID(),date:today}]);setComparison(null);setConfirm(null);}
 function changeLine(line){setLines(old=>old.map(x=>x.id===line.id?line:x));setComparison(null);setConfirm(null);setChosen({});}
 function removeLine(id){setLines(old=>old.filter(x=>x.id!==id));setComparison(null);setConfirm(null);setChosen({});}
 function checked(line){return line.reviewed&&bankTitle(line.title)&&isStatementDate(line.date)&&line.date<=today&&statementMoney(line.amount)!==null&&(!line.currency||line.currency===account?.currency);}
 async function compare(){
  if(!account||!lines.length||!lines.every(checked)||working)return;
  setWorking('compare');setComparison(null);setConfirm(null);setChosen({});setNotice(null);
  const cancel=new AbortController();network.current=cancel;
  try{
   const days=[...new Set(lines.flatMap(x=>nearbyStatementDays(x.date)))], ledger=[];
   for(let offset=0;;offset+=500){
    const {data,error}=await supabase.from('transactions').select('id,kind,type,amount,occurred_on,note,account_id')
      .eq('user_id',userId).eq('currency',account.currency).or('account_id.eq.'+account.id+',account_id.is.null').in('occurred_on',days)
      .order('occurred_on',{ascending:false}).order('id',{ascending:true}).range(offset,offset+499).abortSignal(cancel.signal);
    if(cancel.signal.aborted)return;
    if(error)throw error;
    ledger.push(...(data??[]));
    if((data?.length??0)<500)break;
    if(offset>=9500)throw Error('Too many records in reviewed dates');
   }
   setComparison(markContestedMatches(lines.map(line=>({...analyzeStatement(line,ledger),line}))));
  }catch{if(!cancel.signal.aborted)setNotice({error:true,message:'ماقدرتش أقرأ حركات الحساب للمقارنة. جرّب تاني.'});}
  finally{if(network.current===cancel){network.current=null;setWorking('');}}
 }
 function beginConfirm(action,line,existing=null){setConfirm({action,line,existing,included:'',agree:false});setNotice(null);}
 async function apply(){
  if(!confirm?.agree||saveInProgress.current||working||!account||(confirm.action==='add'&&!confirm.included))return;
  const {action,line,existing,included}=confirm;
  const payload={p_account:account.id,p_date:line.date,p_direction:line.direction,p_amount:statementMoney(line.amount),p_action:action,
   p_entry:existing?.id??null,p_expected:existing?.amount??null,p_title:action==='add'?bankTitle(line.title):null,
   p_already_in_balance:action==='add'?included==='yes':null};
  const key=JSON.stringify(payload);
  if(saveAttempt.current?.key!==key)saveAttempt.current={key,id:crypto.randomUUID()};
  saveInProgress.current=true;setWorking('save');setNotice(null);
  try{
   const {error,data}=await supabase.rpc('budget_statement_apply',{...payload,p_request:saveAttempt.current.id});
   if(error||!data){
    const text=unavailable(error)?'الحفظ لسه مش مفعّل في قاعدة البيانات. ما اتغيرش أي مبلغ.':error?.code==='23505'?'فيه حركة محتملة موجودة في الدفتر. راجع الحركات قبل الإضافة عشان ما تتسجّلش مرتين.':error?.code==='40001'?'الحركة اتغيرت بعد المقارنة. قارن تاني قبل الحفظ.':'الحفظ ما تأكّدش. راجع النتيجة وحاول بنفس البيانات.';
    setNotice({error:true,message:text});return;
   }
   setPosted(old=>({...old,[line.id]:{id:data,action}}));
   // A candidate may be shared by two reviewed statement rows. Disable stale
   // comparisons after a successful write instead of reusing an old selection.
   setComparison(null);setChosen({});setConfirm(null);saveAttempt.current=null;refresh();
   setNotice({message:action==='add'?'اتسجّلت الحركة مرة واحدة. اعمل مقارنة تاني لباقي السطور.':'اتصحّح مبلغ الحركة نفسها من غير إنشاء حركة جديدة. اعمل مقارنة تاني لباقي السطور.'});
  }catch{setNotice({error:true,message:'الحفظ ما تأكّدش. لو حاولت بنفس البيانات مش هتتسجّل مرتين.'});}
  finally{saveInProgress.current=false;setWorking('');}
 }
 const active=!!working;
 return <section className="panel statement-page" aria-labelledby="statement-heading">
  <div className="statement-intro"><span className="brand-mark" aria-hidden="true">م</span><div><div className="eyebrow">ميزانيتي</div><h2 id="statement-heading">مطابقة كشف البنك</h2></div></div>
  <label className="statement-account">اختار الحساب<select value={accountId} onChange={e=>changeAccount(e.target.value)} disabled={working==='save'}><option value="">اختر حساب</option>{accounts.map(x=><option key={x.id} value={x.id}>{x.name} · {x.currency}</option>)}</select></label>
  {account&&<>
   <div className="statement-balance"><div>الرصيد المطابق</div><strong><bdi>{current?.row?.last_balance!=null?money(current.row.last_balance,account.currency):'—'}</bdi></strong>
    <p>{!current?'جارٍ تحميل آخر مطابقة…':current.error?'آخر مطابقة مش متاحة دلوقتي.':current.row?.last_day?'آخر مطابقة: '+dates(current.row.last_day)+(current.row.last_basis==='current'?' · وقت التسجيل':' · نهاية اليوم'):'مفيش مطابقة محفوظة للحساب ده.'}</p>
    <p>{gap===null?'الفرق محتاج رصيد كشف وتاريخ مؤكدين.':<>الفرق اللي محتاج مراجعة: <bdi>{gap>0?'+ ':gap<0?'− ':''}{money(Math.abs(gap),account.currency)}</bdi></>}</p>
   </div>
   <details className="statement-details"><summary>قارن رصيد نهاية يوم من الكشف</summary><p className="muted">اكتب رصيد نهاية اليوم بعملة الحساب. المقارنة مع رصيد ميزانيتي لنهاية نفس اليوم، ومش بتعدّل الرصيد.</p>
    <div className="statement-fields"><label>تاريخ نهاية اليوم<input type="date" max={today} value={statementDate} onChange={e=>setStatementDate(e.target.value)}/></label>
    <label>رصيد نهاية اليوم ({account.currency})<input dir="ltr" inputMode="decimal" value={statementBalance} onChange={e=>setStatementBalance(e.target.value)} maxLength={24}/></label></div>
    {statementDate>=today&&<p>رصيد النهارده لسه ممكن يتغير. اختار يوم انتهى أو استخدم مطابقة الرصيد الحالي من الحسابات.</p>}
    {verifiedClose!==null&&current?.row?.as_of_ledger!=null&&<p>رصيد الدفتر لنهاية اليوم: <bdi>{money(current.row.as_of_ledger,account.currency)}</bdi></p>}
   </details>
   <div className="statement-headline"><h3>راجع الحركات</h3><span className="muted">{source==='image'?'من صورة الكشف':'الكشف مقابل الدفتر'}</span></div>
   {lines.length===0&&!comparison&&<p className="muted">اختار صورة واضحة أو أضف سطر يدويًا. مش هنحفظ أي حركة من غير مراجعتك وتأكيدك.</p>}
   {comparison&&<div className="statement-result-list">{comparison.map(row=>{
    const {line}=row;
    const reserved=new Set(Object.entries(posted).filter(([otherId])=>otherId!==line.id).map(([,v])=>v.id));
    const candidates=row.candidates.filter(x=>!reserved.has(x.id));
    const manual=candidates.find(x=>x.id===chosen[line.id]), existing=manual??(candidates.some(x=>x.id===row.exact?.id)?row.exact:null);
    const display=posted[line.id]?'matched':existing?(statementMoney(existing.amount)===statementMoney(line.amount)?'matched':'different'):row.exact&&reserved.has(row.exact.id)?'ambiguous':row.status;
    const duplicate=row.candidates.some(x=>statementMoney(x.amount)===statementMoney(line.amount)&&x.id!==existing?.id);
    return <article className="statement-result" key={line.id}>
     <div className="statement-result-top"><div><strong>{line.title}</strong><p className="muted">{dates(line.date)}</p></div>
      <span className={'statement-badge status-'+display}>{icons[display]} {labels[display]}</span></div>
     <div className="statement-compare">
      <div><span className="muted">الكشف</span><Direction direction={line.direction} amount={line.amount} currency={account.currency}/></div>
      <div><span className="muted">الدفتر</span>{posted[line.id]?<Direction direction={line.direction} amount={line.amount} currency={account.currency}/>:existing?<Direction direction={line.direction} amount={existing.amount} currency={account.currency}/>:<strong>{display==='neutral'?'من الحسابات':'مفيش قيد مؤكَّد'}</strong>}</div>
     </div>
     {display==='neutral'&&<p className="muted">التحويلات بين حساباتك تتسجّل كتحويل، مش كدخل أو مصروف.</p>}
     {posted[line.id]&&<p className="muted">اتراجع واتحفظ.</p>}
     {!posted[line.id]&&display!=='neutral'&&candidates.length>0&&<label>الحركة المقابلة (نفس اليوم والنوع)<select value={manual?.id??row.exact?.id??''} onChange={e=>{setChosen({...chosen,[line.id]:e.target.value});setConfirm(null);}} disabled={active}>
      <option value="">اختار من الدفتر لو دي نفس الحركة</option>{candidates.map(x=><option key={x.id} value={x.id}>{bankTitle(x.note)||'بدون وصف'} · {money(x.amount,account.currency)}</option>)}</select></label>}
     {!posted[line.id]&&!duplicate&&!row.nearby?.length&&display==='missing'&&!existing&&<button type="button" className="btn secondary" disabled={active} onClick={()=>beginConfirm('add',line)}>راجع إضافة الحركة الناقصة</button>}
     {!posted[line.id]&&!duplicate&&display==='different'&&existing&&<button type="button" className="btn secondary" disabled={active} onClick={()=>beginConfirm('correct',line,existing)}>راجع تصحيح المبلغ</button>}
     {row.nearby?.length>0&&display!=='matched'&&<div className="muted"><p>فيه حركة قريبة في الدفتر، بس يومها مختلف أو مش مربوطة بحساب. راجعها في «الحركات» قبل ما تضيف نسخة تانية.</p><ul>{row.nearby.slice(0,4).map(x=><li key={x.id}>{bankTitle(x.note)||'بدون وصف'} · {dates(x.occurred_on)} · <bdi>{money(x.amount,account.currency)}</bdi>{x.account_id===null?' · مش مربوطة بحساب':''}</li>)}</ul></div>}
     {duplicate&&display!=='matched'&&<p className="muted">فيه مبلغ مطابق في نفس اليوم. اختار الحركة لو دي نفسها بدل ما تضيفها تاني.</p>}
    </article>;
   })}</div>}
   {confirm&&<fieldset className="statement-confirm" disabled={working==='save'}><legend>قبل التأكيد</legend>
    <p>{confirm.line.title} · {dates(confirm.line.date)}</p>
    {confirm.action==='correct'?<p>من <bdi>{money(confirm.existing.amount,account.currency)}</bdi> إلى <bdi>{money(confirm.line.amount,account.currency)}</bdi>. هيتعدل المبلغ بس، وإثبات العملية يفضل زي ما هو.</p>:
    <><Direction direction={confirm.line.direction} amount={confirm.line.amount} currency={account.currency}/><label>الحركة محسوبة في آخر رصيد مطابق أو الرصيد الافتتاحي؟<select value={confirm.included} onChange={e=>setConfirm({...confirm,included:e.target.value,agree:false})}><option value="">اختار إجابة</option><option value="yes">أيوه، ما تحسبهاش مرة تانية</option><option value="no">لأ، احسبها في الرصيد</option></select></label></>}
    <label className="statement-check"><input type="checkbox" checked={confirm.agree} onChange={e=>setConfirm({...confirm,agree:e.target.checked})}/> أؤكد الحركة والمبلغ من الكشف</label>
    <div className="form-actions"><button type="button" className="btn" disabled={!confirm.agree||(confirm.action==='add'&&!confirm.included)||active} onClick={apply}>{working==='save'?'جارٍ الحفظ…':'أكد واحفظ'}</button>
    <button type="button" className="btn secondary" onClick={()=>setConfirm(null)}>إلغاء</button></div>
   </fieldset>}
   {notice&&<p role={notice.error?'alert':'status'} className={'notice'+(notice.error?' notice-error':'')}>{notice.message}</p>}
   {!comparison&&lines.length>0&&<div className="statement-edit-list">{lines.map((line,i)=><div key={line.id}>
    {posted[line.id]?<p>{line.title} · اتراجع واتحفظ.</p>:<><ReviewRow line={line} order={i} onEdit={changeLine} currency={account.currency} today={today} disabled={active}/>
     <button type="button" className="quiet" disabled={active} onClick={()=>removeLine(line.id)}>استبعد السطر {i+1} من المراجعة</button></>}
   </div>)}</div>}
   {comparison&&<button type="button" className="quiet" disabled={active} onClick={()=>{setComparison(null);setConfirm(null);setChosen({});}}>ارجع للسطور قبل المقارنة</button>}
   <label className="btn statement-upload">اختيار صورة الكشف<input type="file" aria-label="اختيار صورة الكشف" accept="image/png,image/jpeg,image/webp" disabled={active} onChange={selectFile}/></label>
   {status&&<p role="status" className="muted">{status}</p>}
   <div className="form-actions"><button type="button" className="btn secondary" disabled={active||lines.length>=60} onClick={appendLine}>أضف سطر يدوي</button>
    <button type="button" className="btn" disabled={active||!lines.length||!lines.every(checked)} onClick={compare}>{working==='compare'?'جارٍ المقارنة…':'قارن بالحركات المسجّلة'}</button></div>
   <p className="muted statement-privacy">الصورة مش بتترفع للسيرفر ومش بنحتفظ بيها. مفيش تعديل قبل ما تراجع وتأكد.</p>
  </>}
 </section>;
}
