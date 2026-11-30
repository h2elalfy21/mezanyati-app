import {entryDetails} from './categories.mjs';
export const kindNames={allowance:'مدخول',expense:'مصروف'};
export const kindFor=r=>r.transfer_recorded?(r.kind==='expense'?'transfer_out':'transfer_in'):r.kind;
export const displayKind=r=>({transfer_out:'تحويل صادر',transfer_in:'تحويل وارد'}[kindFor(r)]??kindNames[r.kind]??r.kind);
export const balance=v=>v.allowance-v.expense+(v.transfer_in||0)-(v.transfer_out||0);
export const minor=value=>Math.round(Number(value)*100);
export const periodRows=(rows,month)=>month?rows.filter(row=>row.occurred_on.startsWith(month+'-')):rows;
export function summarize(rows) {
 const totals=new Map([['EGP',{allowance:0,expense:0}]]);
 for(const row of rows){
  if(!Object.hasOwn(kindNames,row.kind))continue;
  if(!totals.has(row.currency))totals.set(row.currency,{allowance:0,expense:0});
  const key=kindFor(row),t=totals.get(row.currency); t[key]=(t[key]||0)+minor(row.amount);
 }
 return Array.from(totals);
}
const esc=value=>String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/gu,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);return n;});
const crc=bytes=>{let n=0xffffffff;for(const b of bytes)n=(n>>>8)^crcTable[(n^b)&255];return (n^0xffffffff)>>>0;};
// OOXML is a small ZIP archive. Use stored entries to avoid dependencies and network requests.
function zip(files){
 const encoder=new TextEncoder(),parts=[],central=[];let offset=0,centralSize=0;
 for(const [name,content] of Object.entries(files)){
  const key=encoder.encode(name),value=encoder.encode(content),hash=crc(value);
  const local=new Uint8Array(30+key.length),head=new DataView(local.buffer);
  head.setUint32(0,0x04034b50,true);head.setUint16(4,20,true);head.setUint16(12,33,true);
  head.setUint32(14,hash,true);head.setUint32(18,value.length,true);head.setUint32(22,value.length,true);head.setUint16(26,key.length,true);local.set(key,30);
  const item=new Uint8Array(46+key.length),entry=new DataView(item.buffer);
  entry.setUint32(0,0x02014b50,true);entry.setUint16(4,20,true);entry.setUint16(6,20,true);entry.setUint16(14,33,true);
  entry.setUint32(16,hash,true);entry.setUint32(20,value.length,true);entry.setUint32(24,value.length,true);entry.setUint16(28,key.length,true);entry.setUint32(42,offset,true);item.set(key,46);
  parts.push(local,value);central.push(item);offset+=local.length+value.length;centralSize+=item.length;
 }
 const end=new Uint8Array(22),tail=new DataView(end.buffer);
 tail.setUint32(0,0x06054b50,true);tail.setUint16(8,central.length,true);tail.setUint16(10,central.length,true);tail.setUint32(12,centralSize,true);tail.setUint32(16,offset,true);
 return new Blob([...parts,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
const ms='http://schemas.openxmlformats.org/spreadsheetml/2006/main',od='http://schemas.openxmlformats.org/officeDocument/2006/relationships',rel='http://schemas.openxmlformats.org/package/2006/relationships';
const textCell=v=>'<c t="inlineStr"><is><t xml:space="preserve">'+esc(v)+'</t></is></c>';
const numberCell=v=>'<c><v>'+v+'</v></c>';
const row=cells=>'<row>'+cells.map(v=>typeof v==='number'?numberCell(v):textCell(v)).join('')+'</row>';
const sheet=(data,widths)=>'<worksheet xmlns="'+ms+'"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews><cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols><sheetData>'+data.map(row).join('')+'</sheetData></worksheet>';
export function workbook(label,period,rows){
 const data=[['التاريخ','النوع','البند','البيان','المبلغ','العملة','فاتورة'],...rows.map(r=>[r.occurred_on,displayKind(r),r.transfer_recorded?'تحويل عائلي':entryDetails(r).label,entryDetails(r).note,(r.kind==='expense'?-1:1)*minor(r.amount)/100,r.currency,r.receipt_type?'مرفقة':'—'])];
 const total=[['السجل',label],['الفترة',period],[ 'العملة','المدخول','المصروف','صافي الفترة','تحويل وارد','تحويل صادر'],...summarize(rows).map(([c,v])=>[c,v.allowance/100,v.expense/100,balance(v)/100,(v.transfer_in||0)/100,(v.transfer_out||0)/100])];
 return zip({
 '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
 '_rels/.rels':'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+od+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':'<workbook xmlns="'+ms+'" xmlns:r="'+od+'"><sheets><sheet name="الملخص" sheetId="1" r:id="rId1"/><sheet name="الحركات" sheetId="2" r:id="rId2"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+od+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+od+'/worksheet" Target="worksheets/sheet2.xml"/></Relationships>',
 'xl/worksheets/sheet1.xml':sheet(total,[24,28,20,20,20,20]),'xl/worksheets/sheet2.xml':sheet(data,[16,16,22,46,16,12,14])
 });
}
