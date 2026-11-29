import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inferPdfReceipt,pdfTextRows} from '../lib/receipt-pdf.mjs';

const invoice=(id,order,total,description='')=>`Tax Invoice
Invoice Nr ${id}
Source Document ${order}
${description}
Subtotal 30.00 AED
VAT 1.50 AED
Total ${total} AED`;
test('groups separate invoices with one source and ignores subtotal/VAT',()=>{
 const a=invoice('TAX-A123','ORDER-01','31.50','Perfume');
 const b=invoice('TAX-A124','ORDER-01','6.00','Delivery Fee');
 const r=inferPdfReceipt([a,b,b]);
 assert.equal(r.amount,37.5);
 assert.equal(r.currency,'AED');
 assert.equal(r.bank,null);
 assert.equal(r.category,'تسوق');
 assert.equal(r.invoiceCount,2);
});
test('unrelated or conflicting invoices require manual total',()=>{
 const a=invoice('TAX-A123','ORDER-01','31.50');
 assert.equal(inferPdfReceipt([a,invoice('TAX-A124','ORDER-02','6.00')]).amount,null);
 assert.equal(inferPdfReceipt([a,invoice('TAX-A123','ORDER-01','6.00')]).amount,null);
 assert.equal(inferPdfReceipt([a,a]).amount,31.5);
 assert.equal(inferPdfReceipt([a,'unreadable page']).amount,null);
});
test('aligns scattered parts in the visual order of rows',()=>{
 const r=(str,x,y)=>({str,transform:[1,0,0,1,x,y]});
 assert.equal(pdfTextRows([r('37.50',250,100),r('Total',100,100),r('AED',360,99.8),r('VAT 2.00',100,110)]),'VAT 2.00\nTotal 37.50 AED');
});

