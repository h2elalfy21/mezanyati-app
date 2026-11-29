begin;
alter table public.transactions add column if not exists payment_method text;
alter table public.transactions drop constraint if exists transactions_payment_method_check;
alter table public.transactions add constraint transactions_payment_method_check check (payment_method in ('cash','debit','credit','card','wallet','transfer'));
create or replace function public.budget_month_funding(date_start date,date_end date)
returns table(currency text,base_balance numeric,inflows numeric,outflows numeric,ending_balance numeric)
language sql stable security invoker set search_path='' as $funding$
 with limits as (
  select date_start s,least(date_end, (now() at time zone 'Asia/Dubai')::date + 1) e
  where date_start=date_trunc('month',date_start)::date
    and date_end=(date_start+interval '1 month')::date
    and date_start <= (now() at time zone 'Asia/Dubai')::date
 ), per_account as (
  select a.currency,a.opening_balance+coalesce(sum(case when t.occurred_on < l.s then v.delta else 0 end),0) base,
      coalesce(sum(case when t.occurred_on >= l.s and v.delta > 0 then v.delta else 0 end),0) incoming,
      coalesce(sum(case when t.occurred_on >= l.s and v.delta < 0 then -v.delta else 0 end),0) outgoing
  from limits l cross join public.budget_accounts a
  left join public.transactions t on t.account_id=a.id and t.user_id=a.user_id and t.currency=a.currency
       and not t.included_in_opening and t.occurred_on < l.e
  cross join lateral (select case coalesce(nullif(to_jsonb(t)->>'kind',''),to_jsonb(t)->>'type') when 'income' then t.amount when 'expense' then -t.amount else 0 end delta) v
  where a.user_id=(select auth.uid()) and a.name !~* '(\mcredit\M|\maafaq\M|آفاق|افاق|كريدت|ائتمان)' and (a.created_at at time zone 'Asia/Dubai')::date < l.e
  group by a.id
 )
 select p.currency,sum(p.base),sum(p.incoming),sum(p.outgoing),sum(p.base+p.incoming-p.outgoing)
 from per_account p group by p.currency
$funding$;
notify pgrst, 'reload schema';
commit;
