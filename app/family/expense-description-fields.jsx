'use client';
import {useEffect,useRef,useState} from 'react';
import {expenseCategories} from './categories.mjs';
import {suggestCategory} from './suggest-category.mjs';

export function ExpenseDescriptionFields() {
 const [description,setDescription]=useState(''),[category,setCategory]=useState('');
 const inputRef=useRef(null);
 const suggested=suggestCategory(description,category);
 useEffect(()=>{
  const form=inputRef.current?.form;
  const reset=()=>{setDescription('');setCategory('');};
  form?.addEventListener('reset',reset);
  return ()=>form?.removeEventListener('reset',reset);
 },[]);
 return <>
  <label>البيان<input ref={inputRef} required name="description" maxLength={275} value={description} onChange={e=>setDescription(e.target.value)} placeholder="مثال: دروس العيال أو خضار السوق"/></label>
  <label>بند المصروف<select required name="category" value={category} onChange={e=>setCategory(e.target.value)}><option value="">اختاري بند المصروف</option>{Object.entries(expenseCategories).map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></label>
  {suggested&&<div className="ledger-category-suggestion">
   <span aria-live="polite">اقتراح: {expenseCategories[suggested]}</span>
   <button type="button" className="ledger-secondary" onClick={()=>setCategory(current=>current||suggested)}>اختاري {expenseCategories[suggested]}</button>
  </div>}
 </>;
}
