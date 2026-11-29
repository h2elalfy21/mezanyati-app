'use client';
import {useState} from 'react';
import {supabase} from '../lib/supabase';

const bucket='mezanyati-receipts';
const types={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/heic':'heic','image/heif':'heif'};
export const acceptReceipt='application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';
export function receiptType(file){return types[file?.type]?file.type:!file?.type&&/\.hei[cf]$/i.test(file?.name??'')?(/\.heic$/i.test(file.name)?'image/heic':'image/heif'):null}
export function receiptError(file){if(!receiptType(file))return 'اختار صورة أو PDF.';if(!file.size||file.size>8388608)return 'حجم الفاتورة لازم يكون أقل من أو يساوي ٨ ميغابايت.';return null}
export async function putReceipt(user,transaction,file){
 const mime=receiptType(file);
 if(!mime||receiptError(file))throw Error('Invalid receipt');
 const path=user+'/'+transaction+'/receipt.'+types[mime];
 const {error}=await supabase.storage.from(bucket).upload(path,file,{contentType:mime,upsert:false,cacheControl:'0'});
 if(error)throw error;
}
export async function receiptList(user,transaction){
 const {data,error}=await supabase.storage.from(bucket).list(user+'/'+transaction,{limit:10,search:'receipt.'});
 if(error)throw error;
 return (data??[]).filter(x=>Object.values(types).some(ext=>x.name==='receipt.'+ext)).map(x=>x.name);
}
export function ReceiptPanel({user,transaction}){
 const base=user+'/'+transaction+'/',store=supabase.storage.from(bucket);
 const [status,setStatus]=useState('closed'),[files,setFiles]=useState([]),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 async function load(){
  setStatus('loading');setMessage('');
  try{setFiles(await receiptList(user,transaction));setStatus('ready')}
  catch{setStatus('error');setMessage('تعذّر فتح الفواتير. جرّب مرة تانية.')}
 }
 async function save(e){
  e.preventDefault();if(busy)return;
  const file=new FormData(e.currentTarget).get('receipt'),problem=receiptError(file);
  if(problem){setMessage(problem);return}
  setBusy(true);setMessage('');
  try{await putReceipt(user,transaction,file);await load();setMessage('اترفقت الفاتورة بالعملية.')}
  catch{setMessage('الفاتورة ما اترفعتش. راجع المرفقات قبل ما تعيد المحاولة.')}
  finally{setBusy(false)}
 }
 async function download(name){
  setBusy(true);setMessage('');
  try{
   const {data,error}=await store.download(base+name);if(error||!data)throw Error('Download failed');
   const url=URL.createObjectURL(data),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }catch{setMessage('تعذّر تنزيل الفاتورة.')}
  finally{setBusy(false)}
 }
 async function remove(name){
  if(!window.confirm('تحذف الفاتورة بس؟ الحركة ورصيدها مش هيتغيروا.'))return;
  setBusy(true);setMessage('');
  try{const {error}=await store.remove([base+name]);if(error)throw error;await load();setMessage('اتحذف المرفق.')}
  catch{setMessage('تعذّر حذف المرفق.')}
  finally{setBusy(false)}
 }
 if(status==='closed')return <button type="button" className="quiet receipt-open" onClick={load}>الفاتورة</button>;
 return <div className="receipt-panel"><div className="receipt-tools"><strong>فاتورة العملية</strong><button type="button" className="quiet" disabled={busy} onClick={()=>setStatus('closed')}>إغلاق</button></div>
 {status==='loading'&&<p role="status">جارٍ تحميل المرفقات…</p>}
 {status==='error'&&<button type="button" className="btn secondary" onClick={load}>حاول تاني</button>}
 {status==='ready'&&(files.length?<div className="receipt-tools">{files.map(name=><div className="receipt-tools" key={name}><button type="button" className="btn secondary" disabled={busy} onClick={()=>download(name)}>تنزيل الفاتورة</button><button type="button" className="quiet" disabled={busy} onClick={()=>remove(name)}>حذف المرفق</button></div>)}</div>:<form className="receipt-tools" onSubmit={save}><label>صورة أو PDF<input type="file" name="receipt" accept={acceptReceipt} required disabled={busy}/></label><button className="btn secondary" disabled={busy}>رفع الفاتورة</button></form>)}
 {message&&<p role="status">{message}</p>}</div>;
}
