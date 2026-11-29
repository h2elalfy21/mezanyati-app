import {test} from 'node:test';
import assert from 'node:assert/strict';
import {choosePaymentAccount,mergeInvoiceAmount,invoiceNote,debitFromBalances} from '../lib/receipt-payment.mjs';

test('USD invoice can be paid from AED without copying dollar amount',()=>{
 const usd=mergeInvoiceAmount({currency:'AED',amount:'',account_id:''},{currency:'USD',amount:20},true);
 assert.equal(usd.currency,'USD');
 assert.equal(usd.amount,'20');
 const aed=choosePaymentAccount(usd,{id:'AED-ACCOUNT',currency:'AED'});
 assert.equal(aed.currency,'AED');
 assert.equal(aed.account_id,'AED-ACCOUNT');
 assert.equal(aed.amount,'');
 assert.match(invoiceNote({...aed,amount:'74.19'},'Item note'),/20 USD.*Item note/);
 assert.equal(choosePaymentAccount({...aed,amount:'74.19'},{id:'CASH',currency:'AED'}).amount,'74.19');
});
test('scanning preserves an already-selected payment currency and confirmed amount',()=>{
 const f={currency:'AED',amount:'74.19',account_id:'BANK'};
 assert.deepEqual(mergeInvoiceAmount(f,{currency:'USD',amount:20},true),{...f,invoice_amount:'20',invoice_currency:'USD'});
 assert.equal(mergeInvoiceAmount({...f,amount:''},{currency:'USD',amount:20},false).amount,'');
});


test('uses only a positive balance difference, rounded to two decimals',()=>{
 assert.equal(debitFromBalances('1000.00','925.81'),'74.19');
 for(const pair of [['','925.81'],['925.81',''],['500','501'],['500','500'],['invalid','50']])assert.equal(debitFromBalances(...pair),null);
});
