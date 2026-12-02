import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite();
const owner='00000000-0000-4000-8000-000000000011', other='00000000-0000-4000-8000-000000000012';
const aed='00000000-0000-4000-8000-000000000021', sar='00000000-0000-4000-8000-000000000022', otherSar='00000000-0000-4000-8000-000000000023';
const before='00000000-0000-4000-8000-000000000031', after='00000000-0000-4000-8000-000000000032', ck='00000000-0000-4000-8000-000000000033';
const role=async(user)=>{await db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+user+"'");};
const rows=async(query,params=[]) => (await db.query(query,params)).rows;
const post = (id,src,from,amount,dst,to,received,date) => db.query(
 'insert into public.budget_fx_transfers(id,source_account_id,source_currency,source_amount,destination_account_id,destination_currency,destination_amount,occurred_on) values ($1,$2,$3,$4,$5,$6,$7,$8)',
 [id,src,from,amount,dst,to,received,date]);
try {
 await db.exec("create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema auth to anon,authenticated; insert into auth.users values ('"+owner+"'),('"+other+"');");
 for(const path of ['schema.sql','migrations/20261129083000_budget_accounts.sql','migrations/20261129090000_account_cards_currencies.sql','migrations/20261130100000_receipt_payment_method.sql']){
  await db.exec(readFileSync(new URL('../supabase/'+path,import.meta.url),'utf8').replace(/create extension if not exists pgcrypto;/,''));
 }
 await db.exec('grant select,insert,update,delete on public.transactions to authenticated;');
 const migration=readFileSync(new URL('../supabase/migrations/20261202012500_budget_fx_and_reconciliation.sql',import.meta.url),'utf8');
 await db.exec(migration);
 await db.exec(migration);
 await db.query("insert into public.budget_accounts(id,user_id,name,currency,opening_balance,created_at) values($1,$4,'Wallet A','AED',2000,'2023-10-01'),($2,$4,'Wallet B','SAR',0,'2023-10-01'),($3,$5,'Other SAR','SAR',0,'2023-10-01')",[aed,sar,otherSar,owner,other]);
 await role(owner);
 await db.query("insert into public.transactions(user_id,kind,amount,currency,category,occurred_on,account_id,included_in_opening) values($1,'expense',100,'AED','food','2023-11-03',$2,false),($1,'income',75,'AED','income','2023-12-01',$2,false),($1,'expense',40,'SAR','food','2023-11-27',$3,false),($1,'income',999,'AED','old','2023-11-22',$2,true),($1,'expense',500,'AED','future',current_date+3,$2,false)",[owner,aed,sar]);
 await post(before,aed,'AED',900,sar,'SAR',915.40,'2023-11-10');
 await assert.rejects(()=>post(before,aed,'AED',900,sar,'SAR',915.40,'2023-11-10'),{code:'23505'});
 await assert.rejects(()=>post(after,aed,'AED',50,otherSar,'SAR',50.91,'2023-11-26'),{code:'23503'});
 await assert.rejects(()=>post(after,aed,'USD',50,sar,'SAR',50.91,'2023-11-26'),{code:'23503'});
 await assert.rejects(()=>post(after,aed,'AED',50.001,sar,'SAR',50.91,'2023-11-26'),{code:'23514'});
 await assert.rejects(()=>post(after,aed,'AED',50,sar,'SAR',50.91,'2999-01-01'),{code:'23514'});
 await post(after,aed,'AED',50,sar,'SAR',50.91,'2023-11-26');
 await db.query("insert into public.budget_balance_checkpoints(id,account_id,currency,as_of,balance) values ($1,$2,'AED','2023-11-21',600)",[ck,aed]);
 await assert.rejects(()=>db.query("insert into public.budget_balance_checkpoints(id,account_id,currency,as_of,balance) values (gen_random_uuid(),$1,'SAR','2023-11-21',100)",[otherSar]),{code:'23503'});
 await assert.rejects(()=>db.query("update public.budget_fx_transfers set source_amount=0 where id=$1",[before]),{code:'42501'});
 const balances=await rows('select currency,opening_balance::text,balance::text from public.budget_account_balances() order by currency');
 assert.deepEqual(balances,[{currency:'AED',opening_balance:'2000.00',balance:'625.00'},{currency:'SAR',opening_balance:'0.00',balance:'926.31'}]);
 const nov=await rows("select * from public.budget_month_funding_v2('2023-11-01','2023-12-01') order by currency");
 assert.deepEqual(nov.map(x=>Object.values(x).map((v,i)=>i?Number(v):v)),[
  ['AED',2000,0,100,-950,-400,550],['SAR',0,0,40,966.31,0,926.31]]);
 const [dec]=await rows("select * from public.budget_month_funding('2023-12-01','2024-01-01') where currency='AED'");
 assert.equal(Number(dec.base_balance),550);assert.equal(Number(dec.ending_balance),625);
 const [oct]=await rows("select * from public.budget_month_funding_v2('2023-10-01','2023-11-01') where currency='AED'");
 assert.equal(Number(oct.ending_balance),2000);assert.equal(Number(oct.reconciliation_net),0);
 const [priorCount]=await rows("select count(*)::int as count from public.transactions where occurred_on between '2023-11-01' and '2023-11-30'");
 assert.equal(priorCount.count,3);
 const day=(await rows("select (now() at time zone 'Asia/Dubai')::date::text as day"))[0].day;
 await db.query("insert into public.transactions(user_id,kind,amount,currency,category,occurred_on,account_id) values($1,'expense',10,'AED','before now',$2,$3)",[owner,day,aed]);
 await db.query("insert into public.budget_balance_checkpoints(id,account_id,currency,as_of,balance,basis) values (gen_random_uuid(),$1,'AED',$2,1110,'current')",[aed,day]);
 assert.equal(Number((await rows("select balance from public.budget_account_balances() where currency='AED'"))[0].balance),1110);
 await db.query("insert into public.transactions(user_id,kind,amount,currency,category,occurred_on,account_id,included_in_opening) values($1,'expense',22,'AED','spent after now',$2,$3,false),($1,'expense',55,'AED','older purchase already included',$2,$3,true)",[owner,day,aed]);
 await post('00000000-0000-4000-8000-000000000034',aed,'AED',30,sar,'SAR',30.67,day);
 assert.equal(Number((await rows("select balance from public.budget_account_balances() where currency='AED'"))[0].balance),1058);
 const [currentMonth]=await rows("select * from public.budget_month_funding_v2(date_trunc('month',$1::date)::date,(date_trunc('month',$1::date)+interval '1 month')::date) where currency='AED'",[day]);
 assert.equal(Number(currentMonth.ending_balance),1058);
 await assert.rejects(()=>db.query("insert into public.budget_balance_checkpoints(id,account_id,currency,as_of,balance,basis) values(gen_random_uuid(),$1,'AED','2023-11-21',555,'current')",[aed]),{code:'23514'});
 await role(other);
 assert.deepEqual(await rows('select id from public.budget_fx_transfers'),[]);
 assert.deepEqual(await rows('select id from public.budget_balance_checkpoints'),[]);
 assert.deepEqual(await rows('select id from public.budget_account_balances()'),[{id:otherSar}]);
 await db.exec('reset role; set role anon;');
 await assert.rejects(()=>rows('select * from public.budget_fx_transfers'),{code:'42501'});
 await assert.rejects(()=>rows('select * from public.budget_account_balances()'),{code:'42501'});
 console.log('FX single-entry, both balances, no P&L inflation, temporal reconciliation, privacy, idempotence, grants and compatibility passed');
} finally { await db.close(); }
