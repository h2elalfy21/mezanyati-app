import test from 'node:test';
import assert from 'node:assert/strict';
import {personalFundingSnapshot,answerCoach,coachAlert,coachLimit,coachRows,prompts} from './budget-coach.mjs';
const scope={scope:'personal',userId:'me',currency:'AED',month:'2026-12',today:'2026-12-10'};
const t=(patch)=>({user_id:'me',occurred_on:'2026-12-05',kind:'expense',currency:'AED',amount:30,category:'طعام',...patch});
const family={...scope,scope:'family',userId:'one',spaceId:'first',currency:'EGP'};
const f=(patch)=>({space_id:'first',occurred_on:'2026-12-07',kind:'expense',currency:'EGP',amount:'60',description:'[MEZ:1:groceries]\nمنتج خاص',...patch});
const numeric=lines=>lines.join(' ').replace(/[٠-٩]/g,n=>String(n.charCodeAt(0)-0x660));
test('personal scope omits foreign identity, currencies, future/other periods, transfers, card repayments and debt',()=>{
 const entries=[
  t({}),t({kind:'income',amount:110}),t({currency:'EGP',amount:900}),
  t({user_id:'someone-else',amount:9999}),t({user_id:undefined}),t({occurred_on:'2026-12-11'}),
  t({occurred_on:'2026-11-15'}),t({category:'تحويل'}),t({category:'سداد كريدت كارد'}),t({kind:'fx_transfer'}),
  t({kind:'debt'}),t({kind:undefined,type:'debt'}),t({amount:0}),t({amount:'Infinity'}),
  t({category:'تحويل داخلي'}),t({fx_transfer_id:'x'}),t({kind:'expense',category:'مواصلات',amount:20}),
 ];
 const rows=coachRows(entries,scope);
 assert.equal(rows.length,3);
 const ans=numeric(answerCoach('فلوسي راحت فين؟',rows,scope));
 assert.match(ans,/50 AED/);assert.match(ans,/طعام: 30 AED/);assert.match(ans,/مواصلات: 20 AED/);
 assert.doesNotMatch(ans,/9999|EGP/);
 assert.deepEqual(coachRows(entries,{...scope,userId:null}),[]);
});
test('conflicting sibling, currency, linked transfer and receipt/payment details never become model inputs',()=>{
 const model=coachRows([f({}),f({kind:'allowance',amount:80}),f({kind:'allowance',amount:1000,status:'pending'}),f({space_id:'other',amount:9999}),
  f({currency:'SAR'}),f({transfer_recorded:true}),f({space_id:undefined}),f({receipt_type:'image/png',purchase_channel:'delivery',purchase_merchant:'private name',amount:10})],family);
 assert.equal(model.length,3);
 assert.deepEqual(Object.keys(model[0]),['kind','cents','category','delivery']);
 const ans=numeric(answerCoach('أوفّر إزاي؟',model,family));
 assert.match(ans,/سوق وبقالة: 70 EGP/);assert.match(ans,/1 من الطلبات/);assert.match(ans,/7 EGP/);
 assert.doesNotMatch(ans,/9999|SAR|private name|منتج خاص/);
});
test('income, unknown or empty data is not converted to fictitious budget or account balance',()=>{
 const r=coachRows([t({})],scope),empty=coachRows([],scope);
 assert.match(answerCoach('صرفي كتير؟',r,scope).join(' '),/الرصيد المتاح للفترة مش ظاهر/);
 assert.match(answerCoach('أكتر حاجة؟',empty,scope).join(' '),/مش هخمّن/);
 assert.match(answerCoach('سؤال مالوش علاقة',r,scope).join(' '),/أقدر أراجع/);
 assert.equal(coachAlert(r,'AED',null),null);
});
test('alerts compare recorded flows against a temporary cap or known allowance',()=>{
 const rows=coachRows([f({amount:80}),f({kind:'allowance',amount:100})],family);
 assert.match(numeric([coachAlert(rows,'EGP',null)]),/80٪/);
 assert.match(numeric([coachAlert(rows,'EGP',7500)]),/5 EGP/);
 assert.equal(coachAlert(rows,'EGP',10100),null);
 assert.match(numeric(answerCoach('هل صرفي عالي؟',rows,family)),/20 EGP/);
 assert.match(numeric(answerCoach('حد الصرف ٧٥',rows,{...family,limit:7500})),/عدّيت الحد بـ 5 EGP/);
 assert.equal(coachLimit('حد الصرف ۵۰۰٫۲۵'),50025);
 assert.equal(coachLimit('حد الصرف 75 AED'),null);
 assert.equal(coachLimit('حد الصرف 0'),null);
});
test('unit math needs same currency and dimension, prints actual comparable unit costs only',()=>{
 const compare=q=>numeric(answerCoach(q,[],family));
 assert.match(compare('قارن ٤٠ / ٥٠٠ جم و ٧٥ / ١ كجم'),/80 EGP لكل كيلو.*75 EGP لكل كيلو.*التاني أوفر/);
 assert.match(compare('قارن 40 / 500 مل مقابل 75 / 1 لتر'),/80 EGP لكل لتر.*75 EGP لكل لتر/);
 assert.match(compare('قارن 40 / 500 جم و 75 / 1 لتر'),/مينفعش/);
 assert.match(compare('قارن 0 / 500 جم و 75 / 1 كجم'),/أكبر من صفر/);
 assert.match(compare('قارن 10 / 1.5 قطعة و 12 / 1 قطعة'),/عدد صحيح/);
 assert.match(compare('قارن 40 AED / 500 جم و 75 EGP / 1 كجم'),/بنفس العملة/);
 assert.match(compare(prompts.at(-1)[1]),/مش سعر سوق/);
});

test('family balance answers distinguish carried funds from this month’s new income',()=>{
 const familyBalance={opening:2065500,allowance:0,available:2065500,expense:553000,closing:1512500};
 const answer=answerCoach('فاضل كام؟',[],{scope:'family',currency:'EGP',familyBalance});
 assert.match(answer[0],/رصيد أول الشهر/);
 assert.match(answer[1],/المدخول الجديد/);
 assert.match(answer[2],/١٥٬١٢٥/);
 assert.equal(coachAlert([], 'EGP', null, familyBalance),null);
});

test('personal cash snapshot uses opening plus received funds and does not classify conversions as spending',()=>{
 const personalBalance=personalFundingSnapshot({base_balance:'1000.00',inflows:'500',outflows:'375',ending_balance:'825',fx_net:'-300'});
 assert.deepEqual(personalBalance,{opening:100000,income:50000,expense:37500,closing:82500,available:120000,share:.3125});
 assert.match(answerCoach('فاضل كام؟',[],{scope:'personal',currency:'AED',personalBalance})[1],/١٬٢٠٠/);
 assert.match(answerCoach('فاضل كام؟',[],{scope:'personal',currency:'AED'})[0],/مش هحسب نسبة الصرف من الدخل لوحده/);
 assert.equal(personalFundingSnapshot({base_balance:0,inflows:0,outflows:100,ending_balance:-100}).share,null);
 assert.equal(personalFundingSnapshot({base_balance:null}),null);
});
