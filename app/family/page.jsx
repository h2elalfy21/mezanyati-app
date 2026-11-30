'use client'
import {useEffect,useRef,useState} from 'react';
import {supabase} from '../../lib/supabase';
import {Ledger} from './ledger';
import {expenseCategories,formatExpense} from './categories.mjs';
import './family.css';

const columns='id,owner_id,member_id,label,accepted_at,revoked_at,invite_expires';
const entryColumns='id,kind,amount,currency,occurred_on,description,receipt_type';
const allowed=['application/pdf','image/jpeg','image/png','image/webp'];
const familyCurrency='EGP';
const dateKey=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const readBase64=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(file);});
function fail(x){if(x.error)throw x.error;return x.data;}
function canRead(space,user){
 return !!space?.accepted_at && (space.member_id===user || (space.owner_id===user&&!space.revoked_at));
}
function shownSpaces(list,user){return list.filter(s=>s.owner_id!==user||!s.revoked_at);}
function sameList(a,b){return a.length===b.length&&a.every((row,i)=>Object.keys(row).length===Object.keys(b[i]).length&&Object.keys(row).every(k=>row[k]===b[i][k]));}

export default function Family(){
 const [account,setAccount]=useState(undefined),[spaces,setSpaces]=useState([]),[active,setActive]=useState(''),[rows,setRows]=useState([]),[loaded,setLoaded]=useState(''),[ready,setReady]=useState(null);
 const [code,setCode]=useState(''),[invite,setInvite]=useState(''),[signup,setSignup]=useState(false),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false);
 const serial=useRef(0),transferRequest=useRef(null);
 const [transfers,setTransfers]=useState(false),[transferTo,setTransferTo]=useState(''),[targetRows,setTargetRows]=useState(null),[transferAmount,setTransferAmount]=useState(''),[transferDate,setTransferDate]=useState(dateKey());
 const user=account===undefined?undefined:(account?.id||null);
 const profile=account?.user_metadata?.family_profile;
 useEffect(()=>{
  setCode(new URLSearchParams(location.hash.slice(1)).get('invite')||sessionStorage.getItem('family-invite')||'');
  if(!supabase){setAccount(null);return;}
  let mounted=true;
  supabase.auth.getSession().then(({data})=>{if(mounted)setAccount(data.session?.user||null)});
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_e,s)=>{if(mounted)setAccount(s?.user||null)});
  return ()=>{mounted=false;subscription.unsubscribe()};
 },[]);
 async function list(preferred){
  const list=shownSpaces(fail(await supabase.from('family_spaces').select(columns).order('created_at')),user);
  setSpaces(list);setActive(current=>preferred|| (list.some(x=>x.id===current)?current:(list[0]?.id||'')));
 }
 useEffect(()=>{
  let mounted=true;
  setTransfers(false);setReady(null);setSpaces([]);setActive('');setLoaded('');setRows([]);setInvite('');
  if(user)supabase.from('family_spaces').select(columns).order('created_at').then(result=>{
   if(!mounted)return;
   if(result.error){setMsg('قسم العيلة لسه مش متاح. جرّب بعد تفعيله.');return;}
   const list=shownSpaces(result.data,user);
   setSpaces(list);setActive(list[0]?.id||'');setReady(user);
  });
  return ()=>{mounted=false};
 },[user]);
 async function refresh(id,quiet=false,isCurrent=()=>true){
  const request=++serial.current;
  const all=[];let supported=true;
  try{
   for(let start=0;;start+=500){
    const query=cols=>supabase.from('family_entries').select(cols).eq('space_id',id).order('occurred_on',{ascending:false}).order('created_at',{ascending:false}).order('id',{ascending:false}).range(start,start+499);
    let result=await query(entryColumns+(supported?',transfer_recorded':''));
    if(start===0&&['42703','PGRST204'].includes(result.error?.code)){supported=false;result=await query(entryColumns);}
    const page=fail(result);
    if(serial.current!==request||!isCurrent())return;
    all.push(...page);if(page.length<500)break;
   }
   setTransfers(supported);setRows(previous=>sameList(previous,all)?previous:all);setLoaded(id);
  }catch{if(!quiet&&isCurrent()&&serial.current===request){setLoaded('');setMsg('مقدرناش نحمّل الحركات. جرّب تحدّث الصفحة.');}}
 }
 async function act(e,task,fallback){e?.preventDefault();if(busy)return;setBusy(true);setMsg('');try{await task()}catch{setMsg(fallback)}finally{setBusy(false)}}
 const space=spaces.find(x=>x.id===active),owner=space?.owner_id===user,member=space?.member_id===user;
 const memberView=!!(ready===user&&user&&member);
 const ownAccounts=spaces.some(s=>s.owner_id===user);
 const name=typeof profile?.name==='string'?profile.name.trim():'', firstName=name.split(/\s+/)[0];
 const shown=loaded===active?rows:[];
 const visible=canRead(space,user);
 const recipients=spaces.filter(s=>s.id!==active&&s.owner_id===user&&s.member_id&&canRead(s,user));
 const validTarget=recipients.some(s=>s.id===transferTo);
 const matches=(list,kind)=>list?.filter(r=>r.kind===kind&&r.currency==='EGP'&&r.occurred_on===transferDate&&Number(r.amount)===Number(transferAmount))||[];
 const matchingOut=matches(shown,'expense'),matchingIn=matches(targetRows,'allowance');
 useEffect(()=>{
  setTargetRows(null);
  if(!owner||!transfers||!validTarget||!transferAmount||!transferDate)return;
  let live=true;
  supabase.from('family_entries').select(entryColumns+',transfer_recorded').eq('space_id',transferTo).eq('kind','allowance').eq('currency','EGP').eq('occurred_on',transferDate).eq('amount',transferAmount).order('created_at').then(result=>{
   if(live&&!result.error)setTargetRows(result.data);
  });
  return ()=>{live=false};
 },[user,owner,transfers,active,transferTo,validTarget,transferDate,transferAmount]);
 useEffect(()=>{setTransferTo('');setTransferAmount('');setTransferDate(dateKey());transferRequest.current=null;},[user,active]);
 useEffect(()=>{setLoaded('');if(user&&active&&visible)void refresh(active);return ()=>{serial.current++}},[user,active,visible]);
 useEffect(()=>{
  if(!user||ready!==user||busy)return;
  let stopped=false,inFlight=false;
  async function check(){
   if(stopped||inFlight||document.visibilityState==='hidden')return;
   inFlight=true;
   try{
    const latest=shownSpaces(fail(await supabase.from('family_spaces').select(columns).order('created_at')),user);
    if(stopped)return;
    const selected=latest.find(x=>x.id===active);
    setSpaces(previous=>sameList(previous,latest)?previous:latest);
    if(!selected){
     if(latest.length)setActive(latest[0].id);
     else if(active)setActive('');
    }
    if(canRead(selected,user))await refresh(active,true,()=>!stopped);
    else{setRows([]);setLoaded('');}
   }catch{/* Keep the last successful view during a transient failure; retry next tick. */}
   finally{inFlight=false;}
  }
  const timer=window.setInterval(check,15000);
  window.addEventListener('focus',check);
  document.addEventListener('visibilitychange',check);
  return ()=>{
   stopped=true;
   window.clearInterval(timer);
   window.removeEventListener('focus',check);
   document.removeEventListener('visibilitychange',check);
  };
 },[user,ready,active,busy]);

 async function auth(e){
  const f=new FormData(e.currentTarget);
  return act(e,async()=>{
    if(code)sessionStorage.setItem('family-invite',code);
    const credentials={email:String(f.get('email')).trim(),password:String(f.get('password'))};
    if(signup){const result=fail(await supabase.auth.signUp({...credentials,options:{emailRedirectTo:location.origin+'/family'}}));if(!result.session)setMsg('أكد بريدك من الرسالة، وبعدها ارجع لنفس رابط الدعوة وسجّل الدخول.');}
    else fail(await supabase.auth.signInWithPassword(credentials));
  },'التسجيل ما تمش. راجع البريد وكلمة السر وتأكيد البريد.');
 }
 async function saveProfile(e){
  const f=new FormData(e.currentTarget),id=user;
  await act(e,async()=>{
   if(!account?.email_confirmed_at)return;
   const name=String(f.get('profile_name')??'').trim();
   const rawAge=String(f.get('profile_age')??'').trim().replace(/[٠-٩۰-۹]/g,d=>String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d)%10));
   const age=rawAge===''?null:Number(rawAge);
   if(!name||name.length>80||(age!==null&&(!/^\d+$/.test(rawAge)||!Number.isInteger(age)||age<1||age>120))){setMsg('اكتبي اسمك، ولو هتضيفي السن اكتبيه بالسنين من ١ لـ١٢٠.');return;}
   const saved=fail(await supabase.auth.updateUser({data:{family_profile:{name,age}}})).user;
   if(saved?.id!==id)throw Error('Profile not confirmed');
   setAccount(current=>current?.id===id?saved:current);
   setMsg('تم حفظ بياناتك.');
  },'البيانات ما اتحفظتش. جرّبي تاني.');
 }
 async function newInvite(e){
  const el=e.currentTarget,f=new FormData(el);
  await act(e,async()=>{
   const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
   const id=fail(await supabase.rpc('family_invite',{p_label:f.get('label'),p_email:f.get('email'),p_code:token}));
   setInvite({id,url:location.origin+'/family#invite='+token});el.reset();
   await list(id);
  },'الدعوة ما اتعملتش. استخدم بريد مختلف عن بريد حسابك.');
 }
 async function accept(e){
  await act(e,async()=>{
   const id=fail(await supabase.rpc('family_accept',{p_code:code.trim()}));
   setCode('');sessionStorage.removeItem('family-invite');history.replaceState(null,'',location.pathname);
   await list(id);setMsg('تم قبول الدعوة.');
  },'الدعوة مش صالحة للحساب ده. تأكدي من البريد المدعو وإنه متأكد، أو اطلبي دعوة جديدة.');
 }
 async function add(e){
  const el=e.currentTarget,f=new FormData(el),id=active,isOwner=owner,attachment=f.get('receipt');
  await act(e,async()=>{
   const note=String(f.get('description')??'').trim();
   const description=isOwner?note:formatExpense(f.get('category'),note);
   if(!description){setMsg('اختاري بند المصروف واكتبي بيان واضح.');return;}
   let receipt=null, mime=null;
   if(!isOwner&&attachment?.size){
    if(attachment.size>4194304||!allowed.includes(attachment.type)){setMsg('ارفق PDF أو صورة JPG أو PNG أو WebP لحد ٤ ميجا.');return;}
    receipt=await readBase64(attachment);mime=attachment.type;
   }
   fail(await supabase.from('family_entries').insert({
    space_id:id,kind:isOwner?'allowance':'expense',amount:String(f.get('amount')),currency:familyCurrency,
    occurred_on:f.get('date'),description,receipt_data:receipt,receipt_type:mime
   }));
   el.reset();await refresh(id);setMsg('اتسجلت.');
  },'الحركة ما اتحفظتش. جرّب تاني.');
 }
 async function recordTransfer(e){
  const form=e.currentTarget,f=new FormData(form);
  await act(e,async()=>{
   if(!owner||!visible||!validTarget||!transfers||!targetRows)return;
   const out=String(f.get('existing_out')||''),incoming=String(f.get('existing_in')||'');
   if(!window.confirm('تسجيل تحويل عائلي من '+space.label+' إلى '+recipients.find(s=>s.id===transferTo).label+' بقيمة '+transferAmount+' جنيه؟ القيد الموجود مش هيتكرر.'))return;
   const args={p_from:active,p_to:transferTo,p_amount:transferAmount,p_date:transferDate,p_existing_out:out||null,p_existing_in:incoming||null};
   const key=JSON.stringify(args);
   if(transferRequest.current?.key!==key)transferRequest.current={key,id:crypto.randomUUID()};
   fail(await supabase.rpc('family_record_transfer',{p_request:transferRequest.current.id,...args}));
   transferRequest.current=null;setTransferTo('');setTransferAmount('');form.reset();await refresh(active);
   setMsg('التحويل اتسجل في الحسابين من غير تكرار.');
  },'التحويل ما اتحفظش. راجع القيد الموجود في الحسابين وتأكد إن المشاركة لسه شغالة.');
 }
 async function download(rowId){
  await act(null,async()=>{
   const item=fail(await supabase.from('family_entries').select('receipt_data,receipt_type').eq('id',rowId).eq('space_id',active).single());
   if(!item.receipt_data||!allowed.includes(item.receipt_type))throw Error('Missing attachment');
   const bytes=Uint8Array.from(atob(item.receipt_data),c=>c.charCodeAt(0));
   const blob=new Blob([bytes],{type:item.receipt_type});
   const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='receipt.'+({'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[blob.type]||'bin');
   document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  },'الفاتورة مش متاحة للحساب ده أو الرابط اتقفل.');
 }
 async function revoke(target){
  if(busy||!target||target.revoked_at)return;
  const owns=target.owner_id===user, belongs=target.member_id===user, pending=owns&&!target.accepted_at;
  if(!owns&&!belongs)return;
  const prompt=pending
   ? 'إلغاء دعوة «'+target.label+'»؟ الرابط هيبطل يشتغل. لو الدعوة اتقبلت للتو، المشاركة هتتوقف من غير حذف البيانات.'
   : owns?'إزالة «'+target.label+'» من حسابات العيلة؟ مش هتشوف حركاته وفواتيره تاني، وحساب صاحبته وبياناتها هيفضلوا موجودين.'
   : 'توقفي مشاركة حركات وفواتير «'+target.label+'»؟ هتفضل بياناتك متاحة ليكي.';
  if(!window.confirm(prompt))return;
  await act(null,async()=>{
   const changed=fail(await supabase.rpc('family_revoke',{p_id:target.id}));
   if(changed!==true){await list();setMsg('الدعوة أو المشاركة اتغيرت. راجع الحالة الحالية.');return;}
   setInvite(current=>current?.id===target.id?'':current);
   if(owns){
    const remaining=spaces.filter(s=>s.id!==target.id);
    setSpaces(remaining);
    if(active===target.id){++serial.current;setRows([]);setLoaded('');setActive(remaining[0]?.id||'');}
   }else{
    setSpaces(previous=>previous.map(s=>s.id===target.id?{...s,revoked_at:new Date().toISOString()}:s));
   }
   setMsg(pending?'تم إلغاء الدعوة.':owns?'اتشال الحساب من قائمتك، من غير حذف بياناته.':'اتوقفت المشاركة.');
  },'التغيير ما تمّش. جرّب تاني.');
 }
 return <main dir="rtl" className={'family-page'+(memberView?' family-member':'')}>
  <header className="ledger-hero"><a href={memberView?'/?view=personal':'/'}>{memberView?'↩ ميزانيتي الشخصية':'↩ ميزانيتي'}</a><h1>{memberView?'مصروفي':'مصروف العيلة'}</h1><p>{memberView?(firstName?'أهلًا يا '+firstName+'. ده سجل مصروفك.':'هنا تتابعي مصروفك وتضيفي الفواتير.'):'اختار حساب واحدة عشان تشوف سجلّها، من غير ما يختلط بميزانيتك الشخصية.'}</p></header>
  {msg&&<p role="status" className="family-status">{msg}</p>}
  {user===undefined?<p>جاري التحميل…</p>:!user? <section className="panel"><h2>{signup?'حساب جديد':'تسجيل الدخول'}</h2>
  {code&&<p>استخدمي نفس الإيميل اللي اتبعتت له الدعوة. المشاركة مش هتبدأ إلا بعد موافقتك.</p>}
  {supabase?<form onSubmit={auth}><label>البريد الإلكتروني<input required name="email" type="email" autoComplete="email"/></label><label>كلمة السر<input required name="password" type="password" autoComplete={signup?'new-password':'current-password'} minLength={signup?8:1}/></label><button disabled={busy}>{signup?'إنشاء الحساب':'دخول'}</button><button type="button" className="ghost" onClick={()=>setSignup(x=>!x)}>{signup?'عندي حساب':'إنشاء حساب جديد'}</button></form>:<p>تسجيل الدخول مش متاح حاليًا.</p>}</section>:<>
  <button type="button" className="ghost" disabled={busy} onClick={()=>act(null,async()=>{await supabase.auth.signOut();setRows([]);setSpaces([])},'الخروج ما تمش.')}>تسجيل خروج</button>
  {ready===user&&<>
   {code&&<section className="panel"><h2>دعوة متابعة المصروف</h2><p>بقبول الدعوة، صاحب الدعوة هيشوف حركات وفواتير السجل ده فقط، من غير ما يعدّل مصروفاتك. تقدري توقفي المشاركة في أي وقت من هنا.</p><form onSubmit={accept}><button disabled={busy}>أوافق وأقبل الدعوة</button><button type="button" className="ghost" onClick={()=>{setCode('');sessionStorage.removeItem('family-invite');history.replaceState(null,'',location.pathname)}}>مش دلوقتي</button></form></section>}
   {spaces.length>0&&(!memberView||spaces.length>1)&&<section className="panel ledger-picker" aria-labelledby="ledger-picker-title">
    <h2 id="ledger-picker-title">حسابات العيلة</h2>
    <div className="ledger-accounts">{spaces.map(s=><div className="ledger-account-card" key={s.id}><button type="button" aria-pressed={s.id===active} disabled={busy} onClick={()=>setActive(s.id)}>
     <span className="ledger-initial" aria-hidden="true">{Array.from(s.label.trim())[0]||'•'}</span><span><strong>{s.label}</strong><small>{s.revoked_at?'المشاركة متوقفة':!s.accepted_at?'في انتظار القبول':'حساب مرتبط'}</small></span>
    </button>
    {s.owner_id===user&&<button type="button" className="ledger-remove" aria-label={(s.accepted_at?'إزالة الحساب':'إلغاء الدعوة')+' '+s.label} disabled={busy} onClick={()=>revoke(s)}>{s.accepted_at?'إزالة الحساب':'إلغاء الدعوة'}</button>}
    </div>)}</div>
   </section>}
   {space&&visible&&<section className="panel ledger-account-page">
    {loaded===active?<Ledger key={user+':'+active} space={space} rows={shown} busy={busy} onReceipt={download} memberView={memberView}>
     <details className="ledger-add"><summary>{owner?'تسجيل مدخول وصل لها':<><span aria-hidden="true">＋</span> إضافة مصروف</>}</summary>
     <form key={active} onSubmit={add}>{!owner&&<label>بند المصروف<select required name="category" defaultValue=""><option value="" disabled>اختاري بند المصروف</option>{Object.entries(expenseCategories).map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></label>}<label>البيان<input required name="description" maxLength={owner?300:275} placeholder={owner?undefined:'مثال: خضار السوق أو دواء من الصيدلية'}/></label><div className="family-grid"><label>المبلغ بالجنيه المصري<input required name="amount" type="number" min=".01" max="999999999999.99" step=".01" inputMode="decimal"/></label><label>التاريخ<input required type="date" name="date" defaultValue={dateKey()}/></label></div>
     {!owner&&<label>الفاتورة (اختياري)<input name="receipt" type="file" accept={allowed.join(',')}/></label>}<button className={owner?'ledger-add-income':'ledger-add-expense'} disabled={busy}>تسجيل</button></form></details>
     {owner&&transfers&&recipients.length>0&&<details className="ledger-add"><summary>تحويل بين حسابين من العيلة</summary>
      <form onSubmit={recordTransfer}><label>الحساب المستلم<select value={transferTo} onChange={e=>setTransferTo(e.target.value)} required><option value="">اختار الحساب</option>{recipients.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <div className="family-grid"><label>المبلغ بالجنيه<input type="number" min=".01" step=".01" max="999999999999.99" value={transferAmount} onChange={e=>setTransferAmount(e.target.value)} required/></label><label>تاريخ التحويل<input type="date" value={transferDate} onChange={e=>setTransferDate(e.target.value)} required/></label></div>
      <p>ده بيسجل حركة حصلت بالفعل، مش بيحوّل فلوس. لو القيد موجود، اختاره بدل ما تضيف حركة جديدة.</p>
      {matchingOut.length>0&&<label>الخروج المسجل<select name="existing_out" key={'out'+transferDate+transferAmount} defaultValue="" required><option value="">اختار القيد اللي يخص التحويل</option>{matchingOut.map(r=><option key={r.id} value={r.id} disabled={r.transfer_recorded}>{r.description.replace(/^\[MEZ:[^\]]+\]\n/,'')}{r.transfer_recorded?' (مرتبط بالفعل)':''}</option>)}</select></label>}
      {matchingIn.length>0&&<label>الدخل المسجل<select name="existing_in" key={'in'+transferTo+transferDate+transferAmount} defaultValue="" required><option value="">اختار القيد اللي يخص التحويل</option>{matchingIn.map(r=><option key={r.id} value={r.id} disabled={r.transfer_recorded}>{r.description}{r.transfer_recorded?' (مرتبط بالفعل)':''}</option>)}</select></label>}
      <button disabled={busy||!validTarget||!targetRows||!transferAmount||!transferDate}>سجّل التحويل في الحسابين</button></form>
     </details>}
    </Ledger>:<p>جاري تحميل الحركات…</p>}
   </section>}
   {space&&!visible&&<section className="panel"><h2>{space.label}</h2><p>{space.revoked_at?'مشاركة الحساب متوقفة.':'هتشوف تفاصيل الحساب بعد قبول الدعوة.'}</p></section>}
   {account?.email_confirmed_at&&(code||spaces.some(s=>s.member_id===user))&&
    <details key={user+':'+(profile?.name?'saved':'new')} className="panel" open={!memberView&&!profile?.name?true:undefined}>
     <summary>{profile?.name?'بياناتي الشخصية':'عرّفينا بنفسك'}</summary>
     <p>اسمك والسن مش بيظهروا في سجل المصروف المشترك. تقدري تعدليهم من هنا في أي وقت.</p>
     <form onSubmit={saveProfile}>
      <label>الاسم<input name="profile_name" autoComplete="name" defaultValue={profile?.name??''} required maxLength={80}/></label>
      <label>السن (اختياري)<input name="profile_age" inputMode="numeric" defaultValue={profile?.age??''} maxLength={3}/></label>
      <button disabled={busy}>حفظ البيانات</button>
     </form>
    </details>}
   {memberView&&<section className="panel ledger-privacy"><details><summary>خصوصية السجل</summary>{space.revoked_at?<p>المشاركة متوقفة، وبيانات السجل لسه عندك.</p>:<><p>المشاركة مع صاحب الدعوة تشمل السجل ده بس. ميزانيتك الشخصية منفصلة.</p><button type="button" className="ledger-secondary ledger-share-control" disabled={busy} onClick={()=>revoke(space)}>وقف المشاركة</button></>}</details></section>}
   {(!code&&!memberView||ownAccounts)&&<details className="panel" open={!spaces.length&&!code?true:undefined}><summary>دعوة واحدة من العيلة</summary><p>اعملي دعوة منفصلة لكل واحدة باستخدام بريدها. الرابط صالح ٧ أيام ويشتغل مع البريد ده بس، ومش بيتبعت تلقائي.</p>
    <form onSubmit={newInvite}><label>اسم السجل<input required name="label" maxLength={80}/></label><label>بريد المدعوة<input required name="email" type="email" maxLength={254}/></label><button disabled={busy}>إنشاء رابط الدعوة</button></form>
    {invite&&spaces.some(s=>s.id===invite.id&&!s.accepted_at)&&<div><label>رابط الدعوة<input dir="ltr" value={invite.url} readOnly onFocus={e=>e.target.select()}/></label><button type="button" className="ghost" onClick={async()=>{try{await navigator.clipboard.writeText(invite.url);setMsg('الرابط اتنسخ.')}catch{setMsg('انسخ الرابط من الخانة.')}}}>نسخ الرابط</button></div>}
   </details>}
  </>}
  </>}
 </main>
}
