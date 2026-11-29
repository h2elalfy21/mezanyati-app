'use client';
import {useEffect,useRef,useState} from 'react';
import {acceptReceipt,receiptError,receiptType} from './receipts';
import {inferReceipt,paymentMethods} from '../lib/receipt-inference.mjs';

const scanTypes=new Set(['image/jpeg','image/png','image/webp']);
export function ReceiptScan({onApply}){
 const [status,setStatus]=useState(''),[suggestion,setSuggestion]=useState(null);
 const seq=useRef(0),active=useRef(null);
 useEffect(()=>()=>{seq.current++;void active.current?.terminate().catch(()=>{})},[]);
 async function choose(e){
  const file=e.target.files?.[0];
  const job=++seq.current;
  await active.current?.terminate().catch(()=>{});
  active.current=null;
  setSuggestion(null);setStatus('');
  if(!file)return;
  const issue=receiptError(file);
  if(issue){setStatus(issue);return}
  if(!scanTypes.has(receiptType(file))){setStatus('الملف هيتحفظ كمرفق. للقراءة التلقائية اختار صورة JPG أو PNG أو WebP.');return}
  setStatus('جارٍ قراءة الصورة على جهازك…');
  let worker,bitmap,render;
  try{
   const {createWorker}=await import('tesseract.js');
   if(job!==seq.current)return;
   const host=window.location.origin+'/receipt-ocr';
   worker=await createWorker(['ara','eng'],1,{workerPath:host+'/worker.min.js',corePath:host+'/core',langPath:host+'/lang',workerBlobURL:false});
   if(job!==seq.current)return;
   active.current=worker;
   let input=file;
   if(typeof createImageBitmap==='function'){
    try{bitmap=await createImageBitmap(file);const s=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));render=document.createElement('canvas');render.width=Math.max(1,Math.round(bitmap.width*s));render.height=Math.max(1,Math.round(bitmap.height*s));const ctx=render.getContext('2d');if(ctx){ctx.fillStyle='#fff';ctx.fillRect(0,0,render.width,render.height);ctx.drawImage(bitmap,0,0,render.width,render.height);input=render}}catch{}
   }
   const {data}=await worker.recognize(input);
   if(job!==seq.current)return;
   let result=data.confidence>=37?inferReceipt(data.text):null;
   if(result?.amount==null&&!result?.recipientCurrency){
    await worker.setParameters({tessedit_pageseg_mode:'11'});
    if(job!==seq.current)return;
    const retry=(await worker.recognize(input)).data;
    if(job!==seq.current)return;
    if(retry.confidence>=37){
     const b=inferReceipt(retry.text);
     if(!result)result=b;
     else if(b.recipientCurrency)result=b;
     else if(b.amount!==null&&!(result.currency&&b.currency&&result.currency!==b.currency)){
       result={...result,amount:b.amount,currency:b.currency??result.currency,category:result.category??b.category,payment:result.payment??b.payment,bank:result.bank??b.bank,last4:result.last4??b.last4};
     }
    }
   }
   if(!result||!Object.values(result).some(x=>x!==null)){setStatus('القراءة مش واضحة. تقدر تكتب التفاصيل بنفسك وتحفظ الصورة.');return}
   setSuggestion(result);setStatus('');
  }catch{if(job===seq.current)setStatus('تعذّرت قراءة الصورة. تقدر تكتب التفاصيل بنفسك وتحفظ المرفق.')}
  finally{bitmap?.close();if(render){render.width=1;render.height=1}if(active.current===worker)active.current=null;await worker?.terminate().catch(()=>{})}
 }
 return <div className="receipt-field">
 <label>الفاتورة (اختياري)<input name="receipt" type="file" accept={acceptReceipt} onChange={choose}/><span>صورة أو PDF لحد ٨ ميغابايت. قراءة الصور تتم على جهازك.</span></label>
 {status&&<p role="status" className="muted">{status}</p>}
 {suggestion&&<div className="receipt-panel">
   <strong>راجع اقتراح الصورة</strong>
   <p>{[suggestion.category&&'التصنيف: '+suggestion.category,suggestion.amount!==null?'الإجمالي المقترح: '+suggestion.amount+(suggestion.currency?' '+suggestion.currency:''):'المبلغ المدفوع مش واضح في الصورة. اكتبه يدويًا',suggestion.recipientAmount?'المستلم: '+suggestion.recipientAmount+' '+suggestion.recipientCurrency:'',suggestion.payment&&'الدفع: '+paymentMethods[suggestion.payment],suggestion.bank&&'البنك الظاهر: '+suggestion.bank,suggestion.last4&&'آخر ٤ أرقام ظاهرة: '+suggestion.last4].filter(Boolean).join(' · ')}</p>
   <p className="muted">اختار الحساب أو الكارت بنفسك. الأرقام الناقصة مش بيتخمّنها التطبيق.</p>
   <button type="button" className="btn secondary" onClick={()=>{onApply(suggestion);setStatus(suggestion.amount===null?'اتطبّقت البيانات اللي ظهرت. اكتب المبلغ واختار البنك أو الكاش قبل الحفظ.':'اتطبّق الاقتراح. راجع المبلغ واختار البنك أو الكاش قبل الحفظ.');setSuggestion(null)}}>استخدم الاقتراح</button>
 </div>}
 </div>;
}
