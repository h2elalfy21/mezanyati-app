-- No financial records are created by this migration.
begin;

-- One audited result per statement action. No statement file or OCR text is stored.
create table if not exists public.budget_statement_actions (
 request_id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 account_id uuid not null,
 currency text not null,
 bank_date date not null,
 direction text not null check (direction in ('income','expense')),
 action text not null check (action in ('add','correct')),
 prior_amount numeric,
 confirmed_amount numeric not null,
 entry_id uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 foreign key (account_id,user_id,currency) references public.budget_accounts(id,user_id,currency)
);
create index if not exists budget_statement_actions_owner on public.budget_statement_actions(user_id,account_id,created_at desc);
alter table public.budget_statement_actions enable row level security;
revoke all on public.budget_statement_actions from public,anon,authenticated;

create or replace function public.budget_statement_summary(p_account uuid,p_closing_date date default null)
returns table (currency text,last_balance numeric,last_day date,last_basis text,last_saved_at timestamptz,as_of_ledger numeric)
language sql stable security invoker set search_path='' as $summary$
 select a.currency,latest.balance,latest.as_of,latest.basis,latest.created_at,
   case when p_closing_date < (now() at time zone 'Asia/Dubai')::date
      and p_closing_date >= (a.created_at at time zone 'Asia/Dubai')::date
   then coalesce(previous.balance,a.opening_balance) + coalesce((
     select sum(m.delta) from public.budget_cash_movements() m where m.account_id=a.id and m.occurs<=p_closing_date
       and (previous.as_of is null or (m.occurs,m.recorded_at)>(previous.as_of,previous.cutoff))
   ),0) end
 from public.budget_accounts a
 left join lateral (
    select c.balance,c.as_of,c.basis,c.created_at from public.budget_balance_checkpoints c where c.account_id=a.id and c.user_id=a.user_id
    order by c.as_of desc,(c.basis='closing') desc,c.created_at desc,c.id desc limit 1
 ) latest on true
 left join lateral (
    select c.balance,c.as_of,case when c.basis='current' then c.created_at else 'infinity'::timestamptz end cutoff
    from public.budget_balance_checkpoints c where c.account_id=a.id and c.user_id=a.user_id and c.as_of<=p_closing_date
    order by c.as_of desc,(c.basis='closing') desc,c.created_at desc,c.id desc limit 1
 ) previous on true
 where a.id=p_account and a.user_id=(select auth.uid())
$summary$;
revoke all on function public.budget_statement_summary(uuid,date) from public,anon;
grant execute on function public.budget_statement_summary(uuid,date) to authenticated;

-- Definer writes mandatory private audit metadata; every transaction read/write
-- below is explicitly pinned to the authenticated owner, account, date and kind.
create or replace function public.budget_statement_apply(
 p_request uuid,p_account uuid,p_date date,p_direction text,p_amount numeric,p_action text,
 p_entry uuid default null,p_expected numeric default null,p_title text default null,p_already_in_balance boolean default null
)
returns uuid language plpgsql security definer set search_path='' as $review$
 declare caller uuid:=auth.uid(); unit text; entry uuid; previous public.budget_statement_actions%rowtype;
 today date:=(now() at time zone 'Asia/Dubai')::date;
 begin
 if caller is null then raise exception using errcode='42501',message='Authentication required'; end if;
 select a.currency into unit from public.budget_accounts a where a.id=p_account and a.user_id=caller;
 if not found then raise exception using errcode='42501',message='Account unavailable'; end if;
 if p_request is null or p_date is null or p_date>today or p_direction is null or p_direction not in ('income','expense')
   or p_amount is null or not (p_amount between 0.01 and 999999999999.99 and p_amount=round(p_amount,2))
   or p_action is null or p_action not in ('add','correct') then
   raise exception using errcode='23514',message='Invalid statement row';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_account::text,127));
 select * into previous from public.budget_statement_actions s where s.request_id=p_request and s.user_id=caller;
 if found then
   if previous.account_id=p_account and previous.bank_date=p_date and previous.direction=p_direction and previous.action=p_action
      and previous.confirmed_amount=p_amount and previous.prior_amount is not distinct from p_expected
      and (p_action='add' or previous.entry_id=p_entry)
   then return previous.entry_id; end if;
   raise exception using errcode='23514',message='Review request mismatch';
 end if;
 if p_action='add' and (p_entry is not null or p_expected is not null or nullif(btrim(p_title),'') is null
     or char_length(btrim(p_title))>120 or p_already_in_balance is null) then
   raise exception using errcode='23514',message='Confirm the new row';
 end if;
 if p_action='correct' then
   if p_entry is null or p_expected is null or p_expected=p_amount then
     raise exception using errcode='23514',message='Select an amount that actually differs';
   end if;
   perform 1 from public.transactions t where t.id=p_entry and t.user_id=caller and t.account_id=p_account and t.currency=unit
     and t.occurred_on=p_date and coalesce(nullif(to_jsonb(t)->>'kind',''),to_jsonb(t)->>'type')=p_direction
     and t.amount=p_expected for update;
   if not found then raise exception using errcode='40001',message='The selected entry has changed'; end if;
 end if;
 if exists(select 1 from public.transactions t where t.user_id=caller and t.account_id=p_account and t.currency=unit and t.occurred_on=p_date
   and coalesce(nullif(to_jsonb(t)->>'kind',''),to_jsonb(t)->>'type')=p_direction and t.amount=p_amount
   and (p_entry is null or t.id<>p_entry)) then
   raise exception using errcode='23505',message='A matching amount is already recorded; inspect before adding again';
 end if;
 -- Known nearby/unassigned candidates must be reviewed in History instead of creating
 -- another copy here. Never relink or move an existing entry in this RPC.
 if p_action='add' and exists(
   select 1 from public.transactions t where t.user_id=caller and t.currency=unit
    and (t.account_id=p_account or t.account_id is null)
    and t.occurred_on between p_date-1 and p_date+1
    and (t.account_id is null or t.occurred_on<>p_date)
    and coalesce(nullif(to_jsonb(t)->>'kind',''),to_jsonb(t)->>'type')=p_direction
    and (t.amount=p_amount
         or lower(btrim(regexp_replace(t.note,'[^[:alnum:]]+',' ','g')))=lower(btrim(regexp_replace(p_title,'[^[:alnum:]]+',' ','g')))
         and nullif(btrim(regexp_replace(p_title,'[^[:alnum:]]+',' ','g')),'') is not null)
 ) then raise exception using errcode='23505',message='Review nearby or unassigned entry before adding'; end if;
 if p_action='correct' then
   -- Only amount is edited; ID, original date, payment method, note, attached proof,
   -- recorded_at and the already-in-balance flag remain unchanged.
   update public.transactions t set amount=p_amount where t.id=p_entry and t.user_id=caller
    and t.account_id=p_account and t.currency=unit and t.occurred_on=p_date and t.amount=p_expected returning t.id into entry;
   if entry is null then raise exception using errcode='40001',message='The selected entry has changed'; end if;
 else
   if exists(select 1 from pg_attribute a where a.attrelid='public.transactions'::regclass and a.attname='type' and not a.attisdropped) then
     insert into public.transactions(user_id,account_id,currency,occurred_on,kind,type,category,note,amount,included_in_opening)
      values(caller,p_account,unit,p_date,p_direction,p_direction,'أخرى',btrim(p_title),p_amount,p_already_in_balance) returning id into entry;
   else
     insert into public.transactions(user_id,account_id,currency,occurred_on,kind,category,note,amount,included_in_opening)
      values(caller,p_account,unit,p_date,p_direction,'أخرى',btrim(p_title),p_amount,p_already_in_balance) returning id into entry;
   end if;
 end if;
 insert into public.budget_statement_actions(request_id,user_id,account_id,currency,bank_date,direction,action,prior_amount,confirmed_amount,entry_id)
 values(p_request,caller,p_account,unit,p_date,p_direction,p_action,p_expected,p_amount,entry);
 return entry;
 end
$review$;
revoke all on function public.budget_statement_apply(uuid,uuid,date,text,numeric,text,uuid,numeric,text,boolean) from public,anon;
grant execute on function public.budget_statement_apply(uuid,uuid,date,text,numeric,text,uuid,numeric,text,boolean) to authenticated;
notify pgrst, 'reload schema';
commit;
