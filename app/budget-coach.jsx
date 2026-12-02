'use client';
import {useEffect,useId,useMemo,useRef,useState} from 'react';
import {answerCoach,coachAlert,coachLimit,coachRows,prompts} from './budget-coach.mjs';
import styles from './budget-coach.module.css';

export function BudgetCoach({scope,userId,space,rows,month,currency,today,familyBalance,personalBalance}){
 if(!userId||!month||!today) return null;
 if(scope==='family'&&!(space?.accepted_at&&(space.member_id===userId||(space.owner_id===userId&&!space.revoked_at))))return null;
 return <CoachSession key={JSON.stringify([scope,userId,space?.id,month,currency])}
  scope={scope} userId={userId} spaceId={space?.id} rows={rows} month={month} currency={currency} today={today} familyBalance={scope==='family'?familyBalance:null} personalBalance={scope==='personal'?personalBalance:null}/>;
}

function CoachSession({scope,userId,spaceId,rows,month,currency,today,familyBalance,personalBalance}){
 const [question,setQuestion]=useState(''),[turns,setTurns]=useState([]),[limit,setLimit]=useState(null);
 const [open,setOpen]=useState(false);
 const list=useRef(null),sequence=useRef(0),labelId=useId();
 const model=useMemo(()=>coachRows(rows,{scope,userId,spaceId,month,currency,today}),[scope,userId,spaceId,rows,month,currency,today]);
 const alert=coachAlert(model,currency,limit,familyBalance??personalBalance,scope);
 const period=new Intl.DateTimeFormat('ar-EG',{timeZone:'UTC',month:'long',year:'numeric'}).format(new Date(month+'-01T12:00:00Z'));
 useEffect(()=>{if(list.current)list.current.scrollTop=list.current.scrollHeight;},[turns]);
 useEffect(()=>{
  const clear=()=>{setTurnState();setOpen(false);};
  const resetOnRestore=e=>{if(e.persisted)clear();};
  window.addEventListener('pagehide',clear);
  window.addEventListener('pageshow',resetOnRestore);
  return ()=>{window.removeEventListener('pagehide',clear);window.removeEventListener('pageshow',resetOnRestore);};
 },[]);
 function setTurnState(){setTurns([]);setLimit(null);setQuestion('');}
 function ask(text,intent){
  const value=text.trim();
  if(!value)return;
  const entered=intent?null:coachLimit(value);
  if(entered)setLimit(entered);
  const messages=answerCoach(value,model,{scope,currency,intent,limit:entered??limit,familyBalance,personalBalance});
  const id=++sequence.current;
  setTurns(current=>[...current.slice(-7),{id,question:value,messages}]);
  setQuestion('');
 }
 return <div className={styles.box} dir="rtl">
  <button type="button" className={styles.toggle} aria-expanded={open} aria-controls={labelId} onClick={()=>setOpen(value=>!value)}>
   <span className={styles.badge} aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path strokeLinecap="round" strokeLinejoin="round" d="M12 2.5 14.1 9.9 21.5 12l-7.4 2.1L12 21.5l-2.1-7.4L2.5 12l7.4-2.1L12 2.5Z"/></svg></span>
   <span className={styles.title}><strong>مافريك، مساعد ميزانيتي</strong><small>{scope==='family'?'الحساب العائلي المفتوح':'ميزانيتك الشخصية'} · {period} · <bdi>{currency}</bdi></small></span>
   <span className={styles.chevron} aria-hidden="true">{open?'⌃':'⌄'}</span>
  </button>
  {alert&&<p className={styles.alert}><bdi>{alert}</bdi></p>}
  <div id={labelId} className={styles.body} hidden={!open}>
   <p className={styles.hint}>بيراجع حركات الحساب ده بس. الشات مش بيتحفظ، ومفيش أي حاجة بتتبعت أو تتسجّل في المصاريف.</p>
   <div className={styles.log} role="log" aria-label="محادثة مساعد ميزانيتي" aria-live="polite" ref={list}>
    {!turns.length&&<p className={styles.answer}>جرّب تسألني: «فلوسي راحت فين؟» أو «أقدر أوفّر من إيه؟»</p>}
    {turns.map(turn=><div className={styles.turn} key={turn.id}><p className={styles.question} dir="auto">{turn.question}</p><div className={styles.answer}>{turn.messages.map((line,index)=><p key={index}><bdi>{line}</bdi></p>)}</div></div>)}
   </div>
   <div className={styles.prompts} aria-label="أسئلة سريعة">{prompts.map(([id,phrase])=><button type="button" key={id} onClick={()=>ask(phrase,id)}>{phrase}</button>)}</div>
   <form className={styles.form} onSubmit={event=>{event.preventDefault();ask(question);}} autoComplete="off">
    <input type="text" aria-label="اكتب سؤال لمساعد ميزانيتي" placeholder="مثال: حد الصرف 500" value={question} onChange={event=>setQuestion(event.target.value)} maxLength={220}/>
    <button disabled={!question.trim()} type="submit">اسأل</button>
   </form>
   {turns.length>0&&<button type="button" className={styles.clear} onClick={setTurnState}>امسح المحادثة</button>}
  </div>
 </div>;
}
