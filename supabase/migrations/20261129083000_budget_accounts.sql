-- Non-destructive account balances. Legacy transactions stay unassigned.
begin;
create table if not exists public.budget_accounts (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 name text not null check (name = btrim(name) and char_length(name) between 1 and 50),
 currency text not null check (currency in ('AED','EGP')),
 opening_balance numeric(14,2) not null,
 created_at timestamptz not null default now(),
 unique (id,user_id,currency)
);
create unique index if not exists budget_accounts_user_currency_name
 on public.budget_accounts(user_id,currency,lower(name));
alter table public.budget_accounts enable row level security;
revoke all on public.budget_accounts from public,anon,authenticated;
grant select,insert on public.budget_accounts to authenticated;
drop policy if exists budget_accounts_select_own on public.budget_accounts;
drop policy if exists budget_accounts_insert_own on public.budget_accounts;
create policy budget_accounts_select_own on public.budget_accounts for select to authenticated
 using ((select auth.uid())=user_id);
create policy budget_accounts_insert_own on public.budget_accounts for insert to authenticated
 with check ((select auth.uid())=user_id);
alter table public.transactions add column if not exists account_id uuid;
alter table public.transactions add column if not exists included_in_opening boolean not null default false;
do $$
begin
 if not exists(select 1 from pg_constraint where conrelid='public.transactions'::regclass and conname='transactions_budget_account_fkey') then
  alter table public.transactions add constraint transactions_budget_account_fkey
   foreign key(account_id,user_id,currency) references public.budget_accounts(id,user_id,currency);
 end if;
end;
$$;
create index if not exists transactions_budget_account_idx on public.transactions(account_id) where account_id is not null;
create or replace function public.check_budget_transaction_account()
returns trigger language plpgsql security invoker set search_path='' as $$
declare operation_kind text := coalesce(nullif(to_jsonb(new)->>'kind',''),to_jsonb(new)->>'type');
begin
 if operation_kind in ('income','expense') and new.account_id is null
    and exists(select 1 from public.budget_accounts a where a.user_id=new.user_id) then
  raise exception 'اختر الحساب أو الكاش لهذه العملية.' using errcode='23514';
 end if;
 if operation_kind='debt' and new.account_id is not null then
  raise exception 'الالتزام لا يغيّر الرصيد.' using errcode='23514';
 end if;
 return new;
end;
$$;
drop trigger if exists check_budget_transaction_account on public.transactions;
create trigger check_budget_transaction_account before insert or update of account_id, user_id, currency
 on public.transactions for each row execute function public.check_budget_transaction_account();
create or replace function public.budget_account_balances()
returns table(id uuid,name text,currency text,opening_balance numeric,balance numeric)
language sql stable security invoker set search_path='' as $$
 select a.id,a.name,a.currency,a.opening_balance,
 a.opening_balance+coalesce(sum(case coalesce(nullif(to_jsonb(t)->>'kind',''),to_jsonb(t)->>'type')
  when 'income' then case when not t.included_in_opening then t.amount else 0 end when 'expense' then case when not t.included_in_opening then -t.amount else 0 end else 0 end),0)
 from public.budget_accounts a left join public.transactions t
 on t.account_id=a.id and t.user_id=a.user_id and t.currency=a.currency
 where a.user_id=(select auth.uid())
 group by a.id order by a.created_at,a.id
$$;
revoke all on function public.budget_account_balances() from public,anon;
grant execute on function public.budget_account_balances() to authenticated;
commit;
