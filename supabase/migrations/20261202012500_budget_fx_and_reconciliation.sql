-- Personal ledger only. This migration does not post any conversion or change existing rows.
begin;
create table if not exists public.budget_fx_transfers (
 id uuid primary key,
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 source_account_id uuid not null,
 source_currency text not null,
 source_amount numeric not null check (source_amount between 0.01 and 999999999999.99 and source_amount=round(source_amount,2)),
 destination_account_id uuid not null,
 destination_currency text not null,
 destination_amount numeric not null check (destination_amount between 0.01 and 999999999999.99 and destination_amount=round(destination_amount,2)),
 occurred_on date not null check (occurred_on <= (now() at time zone 'Asia/Dubai')::date),
 note text not null default '' check (char_length(note)<=300),
 created_at timestamptz not null default clock_timestamp(),
 check (source_account_id<>destination_account_id and source_currency<>destination_currency),
 foreign key(source_account_id,user_id,source_currency) references public.budget_accounts(id,user_id,currency),
 foreign key(destination_account_id,user_id,destination_currency) references public.budget_accounts(id,user_id,currency)
);
create index if not exists budget_fx_transfers_owner_date on public.budget_fx_transfers(user_id,occurred_on desc,created_at desc,id desc);
create index if not exists budget_fx_transfers_source on public.budget_fx_transfers(source_account_id,occurred_on);
create index if not exists budget_fx_transfers_destination on public.budget_fx_transfers(destination_account_id,occurred_on);
alter table public.budget_fx_transfers enable row level security;
revoke all on public.budget_fx_transfers from public,anon,authenticated;
grant select,insert(id,source_account_id,source_currency,source_amount,destination_account_id,destination_currency,destination_amount,occurred_on,note) on public.budget_fx_transfers to authenticated;
drop policy if exists budget_fx_transfers_own_select on public.budget_fx_transfers;
drop policy if exists budget_fx_transfers_own_insert on public.budget_fx_transfers;
create policy budget_fx_transfers_own_select on public.budget_fx_transfers for select to authenticated using (user_id=(select auth.uid()));
create policy budget_fx_transfers_own_insert on public.budget_fx_transfers for insert to authenticated with check (user_id=(select auth.uid()));
create table if not exists public.budget_balance_checkpoints (
 id uuid primary key,
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 account_id uuid not null,
 currency text not null,
 as_of date not null check (as_of <= (now() at time zone 'Asia/Dubai')::date),
 balance numeric not null check (balance between -999999999999.99 and 999999999999.99 and balance=round(balance,2)),
 basis text not null default 'closing' check (basis in ('current','closing')),
 created_at timestamptz not null default clock_timestamp(),
 check (basis='closing' or as_of=(created_at at time zone 'Asia/Dubai')::date),
 foreign key(account_id,user_id,currency) references public.budget_accounts(id,user_id,currency)
);
create index if not exists budget_balance_checkpoints_account on public.budget_balance_checkpoints(account_id,as_of desc,created_at desc,id desc);
alter table public.budget_balance_checkpoints enable row level security;
revoke all on public.budget_balance_checkpoints from public,anon,authenticated;
grant select,insert(id,account_id,currency,as_of,balance,basis) on public.budget_balance_checkpoints to authenticated;
drop policy if exists budget_balance_checkpoints_own_select on public.budget_balance_checkpoints;
drop policy if exists budget_balance_checkpoints_own_insert on public.budget_balance_checkpoints;
create policy budget_balance_checkpoints_own_select on public.budget_balance_checkpoints for select to authenticated using (user_id=(select auth.uid()));
create policy budget_balance_checkpoints_own_insert on public.budget_balance_checkpoints for insert to authenticated with check (user_id=(select auth.uid()));

-- Authoritative signed cash movements. An FX conversion is a single document with
-- one signed leg per account. It never enters public.transactions or spending reports.
create or replace function public.budget_cash_movements()
returns table(account_id uuid, occurs date, delta numeric, is_fx boolean, recorded_at timestamptz)
language sql stable security invoker set search_path='' as $movements$
 select t.account_id,t.occurred_on,case coalesce(nullif(to_jsonb(t)->>'kind',''),to_jsonb(t)->>'type')
   when 'income' then t.amount when 'expense' then -t.amount else 0 end,false,t.created_at
 from public.transactions t
 join public.budget_accounts a on a.id=t.account_id and a.user_id=t.user_id and a.currency=t.currency
 where t.user_id=(select auth.uid()) and not t.included_in_opening
 union all
 select f.source_account_id,f.occurred_on,-f.source_amount,true,f.created_at from public.budget_fx_transfers f where f.user_id=(select auth.uid())
 union all
 select f.destination_account_id,f.occurred_on,f.destination_amount,true,f.created_at from public.budget_fx_transfers f where f.user_id=(select auth.uid())
$movements$;
revoke all on function public.budget_cash_movements() from public,anon;
grant execute on function public.budget_cash_movements() to authenticated;

create or replace function public.budget_account_balances()
returns table(id uuid,name text,currency text,opening_balance numeric,balance numeric)
language sql stable security invoker set search_path='' as $accounts$
 select a.id,a.name,a.currency,a.opening_balance,coalesce(c.balance,a.opening_balance)+coalesce(sum(m.delta),0)
 from public.budget_accounts a
 left join lateral (
  select x.balance,x.as_of,case when x.basis='current' then x.created_at else 'infinity'::timestamptz end cutoff from public.budget_balance_checkpoints x where x.account_id=a.id and x.user_id=a.user_id
   and x.as_of <= (now() at time zone 'Asia/Dubai')::date
  order by x.as_of desc,(x.basis='closing') desc,x.created_at desc,x.id desc limit 1
 ) c on true
 left join public.budget_cash_movements() m on m.account_id=a.id
    and (c.as_of is null or (m.occurs,m.recorded_at)>(c.as_of,c.cutoff))
    and m.occurs <= (now() at time zone 'Asia/Dubai')::date
 where a.user_id=(select auth.uid())
 group by a.id,c.balance order by a.created_at,a.id
$accounts$;
revoke all on function public.budget_account_balances() from public,anon;
grant execute on function public.budget_account_balances() to authenticated;

create or replace function public.budget_month_funding_v2(date_start date,date_end date)
returns table(currency text,base_balance numeric,inflows numeric,outflows numeric,fx_net numeric,reconciliation_net numeric,ending_balance numeric)
language sql stable security invoker set search_path='' as $funding$
 with limits as (
  select date_start s,least(date_end,(now() at time zone 'Asia/Dubai')::date+1) e
  where date_start=date_trunc('month',date_start)::date
    and date_end=(date_start+interval '1 month')::date
    and date_start <= (now() at time zone 'Asia/Dubai')::date
 ), per_account as (
  select a.currency,
   coalesce(prior.balance,a.opening_balance)+coalesce(sum(m.delta) filter(where m.occurs<l.s and (prior.as_of is null or (m.occurs,m.recorded_at)>(prior.as_of,prior.cutoff))),0) base,
   coalesce(sum(m.delta) filter(where m.occurs>=l.s and not m.is_fx and m.delta>0),0) incoming,
   coalesce(sum(-m.delta) filter(where m.occurs>=l.s and not m.is_fx and m.delta<0),0) outgoing,
   coalesce(sum(m.delta) filter(where m.occurs>=l.s and m.is_fx),0) fx,
   coalesce(last_c.balance,a.opening_balance)+coalesce(sum(m.delta) filter(where last_c.as_of is null or (m.occurs,m.recorded_at)>(last_c.as_of,last_c.cutoff)),0) closing
  from limits l cross join public.budget_accounts a
  left join lateral (
   select x.balance,x.as_of,case when x.basis='current' then x.created_at else 'infinity'::timestamptz end cutoff from public.budget_balance_checkpoints x where x.account_id=a.id and x.user_id=a.user_id and x.as_of<l.s
   order by x.as_of desc,(x.basis='closing') desc,x.created_at desc,x.id desc limit 1
  ) prior on true
  left join lateral (
   select x.balance,x.as_of,case when x.basis='current' then x.created_at else 'infinity'::timestamptz end cutoff from public.budget_balance_checkpoints x where x.account_id=a.id and x.user_id=a.user_id and x.as_of<l.e
   order by x.as_of desc,(x.basis='closing') desc,x.created_at desc,x.id desc limit 1
  ) last_c on true
  left join public.budget_cash_movements() m on m.account_id=a.id and m.occurs < l.e
  where a.user_id=(select auth.uid()) and a.name !~* '(\mcredit\M|\maafaq\M|آفاق|افاق|كريدت|ائتمان)'
   and (a.created_at at time zone 'Asia/Dubai')::date < l.e
  group by a.id,prior.balance,last_c.balance
 )
 select p.currency,sum(p.base),sum(p.incoming),sum(p.outgoing),sum(p.fx),sum(p.closing-p.base-p.incoming+p.outgoing-p.fx),sum(p.closing) from per_account p group by p.currency
$funding$;
revoke all on function public.budget_month_funding_v2(date,date) from public,anon;
grant execute on function public.budget_month_funding_v2(date,date) to authenticated;

-- Keep the old five-column RPC available until all clients have refreshed.
create or replace function public.budget_month_funding(date_start date,date_end date)
returns table(currency text,base_balance numeric,inflows numeric,outflows numeric,ending_balance numeric)
language sql stable security invoker set search_path='' as $legacy$
 select f.currency,f.base_balance,f.inflows,f.outflows,f.ending_balance
 from public.budget_month_funding_v2(date_start,date_end) f
$legacy$;
revoke all on function public.budget_month_funding(date,date) from public,anon;
grant execute on function public.budget_month_funding(date,date) to authenticated;
notify pgrst, 'reload schema';
commit;
