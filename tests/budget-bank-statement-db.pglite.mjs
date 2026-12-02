import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite();
const user='00000000-0000-4000-8000-000000000001', stranger='00000000-0000-4000-8000-000000000002';
const account='00000000-0000-4000-8000-000000000011', otherAccount='00000000-0000-4000-8000-000000000012';
const tx='00000000-0000-4000-8000-000000000021', laterTx='00000000-0000-4000-8000-000000000022';
let n=100;
const request=()=>('00000000-0000-4000-8000-'+String(++n).padStart(12,'0'));
const q=async(s,a=[]) => (await db.query(s,a)).rows;
const role=async owner=>db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+owner+"'");
const post=async(id,acc,date,dir,amount,action,entry=null,expected=null,title=null,included=null)=>
 q('select public.budget_statement_apply($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as id',[id,acc,date,dir,amount,action,entry,expected,title,included]);
const sql=p=>readFileSync(new URL('../supabase/'+p,import.meta.url),'utf8');
try{
 await db.exec("create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema auth to anon,authenticated; insert into auth.users values ('"+user+"'),('"+stranger+"');");
 for(const path of ['schema.sql','migrations/20261129083000_budget_accounts.sql','migrations/20261129090000_account_cards_currencies.sql','migrations/20261130100000_receipt_payment_method.sql','migrations/20261202012500_budget_fx_and_reconciliation.sql','migrations/20261202015000_budget_bank_statement.sql']){
  await db.exec(sql(path).replace(/create extension if not exists pgcrypto;/,''));
 }
 await db.exec(sql('migrations/20261202015000_budget_bank_statement.sql'));
 await db.exec("grant select,insert,update,delete on public.transactions to authenticated; alter table public.transactions add column type text; create table proof(entry_id uuid primary key, private_object text);");
 await q("insert into public.budget_accounts(id,user_id,name,currency,opening_balance,created_at) values($1,$2,'Test SAR','SAR',1000,'2023-11-01'),($3,$4,'Other USD','USD',900,'2023-11-01')",[account,user,otherAccount,stranger]);
 await q("insert into public.transactions(id,user_id,kind,type,amount,currency,category,note,occurred_on,account_id,payment_method) values($1,$3,'expense','expense',100,'SAR','Travel','Train','2023-11-03',$4,'debit'),($2,$3,'expense','expense',40,'SAR','Food','Grocery','2023-11-05',$4,'cash')",[tx,laterTx,user,account]);
 await q("insert into proof values($1,'unchanged/pointer')",[tx]);
 await role(user);
 assert.equal((await q('select as_of_ledger from public.budget_statement_summary($1,$2)',[account,'2023-11-04']))[0].as_of_ledger,'900.00');
 await q("insert into public.budget_balance_checkpoints(id,account_id,currency,as_of,balance,basis) values(gen_random_uuid(),$1,'SAR','2023-11-04',875,'closing')",[account]);
 const summary=(await q('select * from public.budget_statement_summary($1,$2)',[account,'2023-11-06']))[0];
 assert.equal(summary.last_balance,'875');assert.equal(Number(summary.as_of_ledger),835);
 assert.equal(await q('select * from public.budget_statement_summary($1,null)',[otherAccount]).then(r=>r.length),0);
 assert.equal((await q("select as_of_ledger from public.budget_statement_summary($1,'2023-10-30')",[account]))[0].as_of_ledger,null);
 assert.equal((await q("select as_of_ledger from public.budget_statement_summary($1,(now() at time zone 'Asia/Dubai')::date)",[account]))[0].as_of_ledger,null);
 await assert.rejects(()=>post(request(),account,'2023-11-03','expense',85,'correct',tx,99),{code:'40001'});
 const corr=request();
 assert.equal((await post(corr,account,'2023-11-03','expense',85,'correct',tx,100))[0].id,tx);
 assert.equal((await post(corr,account,'2023-11-03','expense',85,'correct',tx,100))[0].id,tx);
 await assert.rejects(()=>post(request(),account,'2023-11-03','expense',85,'add',null,null,'Duplicate',false),{code:'23505'});
 await assert.rejects(()=>post(request(),otherAccount,'2023-11-05','expense',4,'add',null,null,'Other owner',false),{code:'42501'});
 await assert.rejects(()=>post(request(),account,'2023-11-05','transfer',4,'add',null,null,'Internal movement',false),{code:'23514'});
 await assert.rejects(()=>post(request(),account,'2023-11-05','income',55,'add',null,null,'Unchecked balance'),{code:'23514'});
 const add=request();
 const [newEntry]=await post(add,account,'2023-11-06','expense',8,'add',null,null,'Bank fees',true);
 assert.equal((await post(add,account,'2023-11-06','expense',8,'add',null,null,'Bank fees',true))[0].id,newEntry.id);
 assert.equal(Number((await q("select balance from public.budget_account_balances()"))[0].balance),835);
 assert.equal((await q("select count(*)::int n from public.transactions"))[0].n,3);
 const [preserved]=await q("select id,amount,payment_method,category,note from public.transactions where id=$1",[tx]);
 assert.deepEqual(preserved,{id:tx,amount:'85.00',payment_method:'debit',category:'Travel',note:'Train'});
 await assert.rejects(()=>q('select * from public.budget_statement_actions'),{code:'42501'});
 await role(stranger);
 await assert.rejects(()=>post(request(),account,'2023-11-03','expense',80,'correct',tx,85),{code:'42501'});
 await db.exec('reset role');
 assert.equal((await q("select count(*)::int n from public.budget_statement_actions"))[0].n,2);
 assert.equal((await q('select private_object from proof where entry_id=$1',[tx]))[0].private_object,'unchanged/pointer');
 await db.exec('set role anon;');
 await assert.rejects(()=>q("select * from public.budget_statement_summary($1,null)",[account]),{code:'42501'});
 await assert.rejects(()=>post(request(),account,'2023-11-05','income',55,'add',null,null,'Anon',false),{code:'42501'});
 console.log('Statement summary, correction-in-place, proof, balance checkpoints, private audit, idempotent duplicate guard and owner grants passed');
}finally{await db.close();}
