-- Expand currencies without rewriting balances, transactions, or existing amounts.
begin;
alter table public.transactions drop constraint if exists transactions_currency_check;
alter table public.transactions add constraint transactions_currency_check check (currency in ('AED','EGP','SAR','USD'));
alter table public.budget_accounts drop constraint if exists budget_accounts_currency_check;
alter table public.budget_accounts add constraint budget_accounts_currency_check check (currency in ('AED','EGP','SAR','USD'));
create or replace function public.check_budget_transaction_account()
returns trigger language plpgsql security invoker set search_path='' as $account_guard$
declare operation_kind text := coalesce(nullif(to_jsonb(new)->>'kind',''),to_jsonb(new)->>'type');
begin
 if operation_kind in ('income','expense','debt') and new.account_id is null
    and exists(select 1 from public.budget_accounts a where a.user_id=new.user_id) then
  raise exception 'اختر الحساب أو الكاش لهذه العملية.' using errcode='23514';
 end if;
 return new;
end;
$account_guard$;
commit;
