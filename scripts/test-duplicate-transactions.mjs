import {test} from 'node:test';
import assert from 'node:assert/strict';
import {duplicateMatch,protectedTransactionId} from '../lib/duplicate-transactions.mjs';
const draft={user_id:'owner-A',account_id:'bank-A',kind:'expense',currency:'AED',category:'تسوق',amount:12.75,occurred_on:'2026-09-03',note:'Sample Shop'};
test('finds exact saved ledger entries regardless of case or punctuation',()=>{
 const saved={...draft,note:'  sample  SHOP!! ',id:'saved-A'};
 assert.deepEqual(duplicateMatch(draft,[saved]),{match:saved,certainty:'exact'});
});
test('flags unverified equivalent payments and considers a receipt date',()=>{
 const saved={...draft,note:'',id:'saved-B'};
 assert.equal(duplicateMatch({...draft,occurred_on:'2026-09-04'},[saved],draft.occurred_on)?.certainty,'possible');
 assert.equal(duplicateMatch(draft,[{...saved,note:'Bank withdrawal notice'}])?.certainty,'possible');
});
test('not a duplicate if payment date, amount, currency, kind or account differs',()=>{
 for(const item of [{occurred_on:'2026-10-03'},{amount:13.75},{currency:'USD'},{kind:'income'},{account_id:'bank-B'}])
  assert.equal(duplicateMatch(draft,[{...draft,...item}]),null);
});
test('transaction ids are stable across devices and identical file resubmissions',async()=>{
 const id=await protectedTransactionId(draft);
 assert.match(id,/^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-a[a-f0-9]{3}-[a-f0-9]{12}$/);
 assert.equal(id,await protectedTransactionId({...draft,note:'  SAMPLE SHOP !'}));
 assert.notEqual(id,await protectedTransactionId({...draft,note:'another legitimate payment'}));
 const f=new Blob(['test PDF contents']);
 assert.equal(await protectedTransactionId(draft,f),await protectedTransactionId({...draft,amount:19,account_id:'bank-B'},f));
 assert.notEqual(await protectedTransactionId(draft,f),await protectedTransactionId({...draft,user_id:'owner-B'},f));
});

