import test from 'node:test';
import assert from 'node:assert/strict';
import {formatExpense} from '../app/family/categories.mjs';
import {purchaseMetadata,reviewPurchase,reviewRequest} from '../app/family/purchase-review.mjs';
const expense={id:'now',kind:'expense',description:formatExpense('groceries','خضار السوق'),occurred_on:'2026-11-30',amount:'275.50',currency:'EGP',purchase_payment:'card',purchase_channel:'store',purchase_merchant:'سوق الحي'};
const earlier={...expense,id:'earlier',occurred_on:'2026-11-27',amount:'200.00'};
test('matches only earlier comparable purchases in the same currency and category',()=>{
 const other=[{...earlier,id:'different-currency',currency:'AED',amount:'1'},{...earlier,id:'allowance',kind:'allowance',amount:'2'},
  {...earlier,id:'same-day',occurred_on:expense.occurred_on,amount:'3'},{...earlier,id:'transfer',transfer_recorded:true,amount:'4'},
  {...earlier,id:'future',occurred_on:'2026-12-01',amount:'5'},{...earlier,id:'other-note',description:formatExpense('groceries','فاكهة السوق'),amount:'6'},
  {...earlier,id:'other-category',description:formatExpense('food','خضار السوق'),amount:'7'}];
 assert.equal(reviewPurchase(expense,other).option,null);
 const review=reviewPurchase(expense,[...other,earlier]);
 assert.deepEqual(review.option,{amount:20000,date:'2026-11-27',merchant:'سوق الحي',difference:7550});
 assert.match(review.categoryTip,/الكيلو/);
 assert.match(review.methodTip,/رسوم/);
});
test('ambiguous old transactions and equal/higher prices are not asserted to be savings',()=>{
 for(const a of [{description:'خضار السوق'},{description:formatExpense('groceries','خضار')}]){
  assert.equal(reviewPurchase({...expense,...a},[{...earlier,...a}]).option,null);
 }
 assert.equal(reviewPurchase(expense,[{...earlier,amount:expense.amount}]).option,null);
});
test('validates member purchase details',()=>{
 const form=new FormData();
 form.set('purchase_merchant',' سوق الحي ');form.set('purchase_payment','card');form.set('purchase_channel','unknown');
 assert.deepEqual(purchaseMetadata(form),{purchase_merchant:'سوق الحي',purchase_payment:'card',purchase_channel:null});
 form.set('purchase_merchant','x'.repeat(101));
 assert.throws(()=>purchaseMetadata(form));
});
test('manual share does not include identifiers, member names, receipts, or comments',()=>{
 const request=reviewRequest({...expense,receipt_data:'NOT-TO-SHARE',member_id:'MEMBER-SECRET',owner_id:'OWNER-SECRET',room_id:'ROOM-SECRET',comments:['PRIVATE-COMMENT']});
 assert.match(request,/275.50 EGP/);
 assert.match(request,/سوق الحي/);
 assert.doesNotMatch(request,/SECRET|NOT-TO-SHARE|PRIVATE-COMMENT/);
});
