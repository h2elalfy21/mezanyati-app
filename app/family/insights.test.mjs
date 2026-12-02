import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cairoDateKey,spendingInsights} from './insights.mjs';
import {formatExpense} from './categories.mjs';
import {suggestCategory} from './suggest-category.mjs';

const row=(kind,amount,occurred_on,category,currency='EGP')=>({kind,amount,occurred_on,currency,description:category?formatExpense(category,'تجربة'):'تجربة'});

test('category suggestions understand Egyptian Arabic without taking over choice',()=>{
 assert.equal(suggestCategory('دروس العيال'),'education');
 assert.equal(suggestCategory('خضار'),'food');
 assert.equal(suggestCategory('٢ كيلو خُضَار من السوق'),'food');
 assert.equal(suggestCategory('فاتورة الكهربا'),'bills');
 assert.equal(suggestCategory('مش خضار'),'');
 assert.equal(suggestCategory('مصروف البيت'),'');
 assert.equal(suggestCategory('دروس العيال وخضار'),'');
 assert.equal(suggestCategory('دروس العيال','personal'),'');
});

test('breakdown includes only dated EGP expenses and keeps older uncategorized entries visible',()=>{
 const inputs=[row('allowance','1000.00','2026-11-01'),row('expense','340.10','2026-11-03','food'),row('expense','9.90','2026-11-04','food'),row('expense','100.00','2026-11-04','transport'),row('expense','50.00','2026-11-05'),row('expense','2000.00','2026-11-01','food','AED'),row('expense','900.00','2026-11-20','health'),row('expense','125.00','2026-10-04','education')];
 const info=spendingInsights(inputs,'','2026-11-05');
 assert.equal(info.expense,50000);
 assert.equal(info.allowance,100000);
 assert.equal(info.warning,'fast');
 assert.deepEqual(info.categories.map(x=>[x.category,x.value,x.share]),[['food',35000,.7],['transport',10000,.2],['uncategorized',5000,.1]]);
 assert.equal(info.daysLeft,25);
 assert.equal(info.increased,3);
 const archived=spendingInsights(inputs,'2026-10','2026-11-05');
 assert.equal(archived.expense,12500);
 assert.equal(archived.warning,null);
 assert.equal(archived.increased,null);
});

test('assesses rising spend with a comparable record and no made-up budget',()=>{
 const records=[row('expense','500','2026-11-08','food'),row('expense','300','2026-10-08','food'),row('expense','5000','2026-10-09','food')];
 const current=spendingInsights(records,'','2026-11-08');
 assert.equal(current.shareSpent,null);
 assert.equal(current.previousExpense,30000);
 assert.equal(current.warning,'rising');
 assert.equal(spendingInsights(records,'','2026-11-25').warning,null);
 assert.equal(spendingInsights(records.slice(0,1),'','2026-11-08').warning,null);
});

test('no fabricated increase or percentage when there are no comparable expenses; Cairo month boundaries',()=>{
 const amounts=[row('allowance','1000','2026-12-01')];
 const info=spendingInsights(amounts,'','2026-12-01');
 assert.equal(info.increased,null);
 assert.deepEqual(info.categories,[]);
 assert.equal(info.warning,null);
 assert.equal(cairoDateKey(new Date('2026-11-30T22:15:00Z')),'2026-12-01');
});

test('monthly summary counts received EGP only, not pending, scheduled, or transfers',()=>{
 const inputs=[
  row('allowance','7000','2026-11-01'),
  {...row('allowance','1000','2026-11-02'),status:'pending'},
  row('allowance','999','2026-11-30'),
  row('allowance','888','2026-11-02',null,'AED'),
  row('expense','1800','2026-11-02','home'),row('expense','1300','2026-11-02','groceries'),
  row('expense','900','2026-11-02','education'),row('expense','50','2026-11-02','personal'),
  {...row('expense','9999','2026-11-02','food'),transfer_recorded:true}
 ];
 const info=spendingInsights(inputs,'2026-11','2026-11-03');
 assert.equal(info.allowance,700000);
 assert.equal(info.expense,405000);
 assert.equal(info.allowance-info.expense,295000);
 assert.deepEqual(info.categories.slice(0,3).map(x=>x.category),['home','groceries','education']);
});

test('family November closing becomes December opening without becoming new income',()=>{
 const inputs=[
  row('allowance','45500','2026-11-01'),row('expense','24845','2026-11-30','home'),
  row('expense','5530','2026-12-01','bills')
 ];
 const nov=spendingInsights(inputs,'2026-11','2026-12-02');
 const dec=spendingInsights(inputs,'2026-12','2026-12-02');
 assert.equal(nov.closing,2065500);
 assert.equal(dec.opening,nov.closing);
 assert.equal(dec.allowance,0);
 assert.equal(dec.closing,1512500);
 assert.equal(dec.shareSpent,5530/20655);
});

test('deficits and cents roll through empty and year-boundary months; ignore other currencies and unposted entries',()=>{
 const inputs=[
  row('expense','10.15','2026-10-20','home'),
  row('allowance','20.22','2027-01-01'),
  row('allowance','999','2026-12-30',null,'AED'),
  {...row('allowance','562','2026-12-30'),status:'pending'},
  {...row('expense','11','2026-12-30','bills'),transfer_recorded:true},
  row('allowance','100','2027-01-02')
 ];
 const nov=spendingInsights(inputs,'2026-11','2027-01-01');
 const dec=spendingInsights(inputs,'2026-12','2027-01-01');
 const jan=spendingInsights(inputs,'2027-01','2027-01-01');
 assert.deepEqual([nov.opening,nov.closing,dec.opening,dec.closing,jan.opening,jan.allowance,jan.closing],
  [-1015,-1015,-1015,-1015,-1015,2022,1007]);
});
