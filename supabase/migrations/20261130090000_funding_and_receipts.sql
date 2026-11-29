begin;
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
  where a.user_id=(select auth.uid()) and (a.created_at at time zone 'Asia/Dubai')::date < l.e
  group by a.id
 )
 select p.currency,sum(p.base),sum(p.incoming),sum(p.outgoing),sum(p.base+p.incoming-p.outgoing)
 from per_account p group by p.currency
$funding$;
revoke all on function public.budget_month_funding(date,date) from public,anon;
grant execute on function public.budget_month_funding(date,date) to authenticated;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('mezanyati-receipts','mezanyati-receipts',false,8388608,array['application/pdf','image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists mezanyati_receipt_select on storage.objects;
drop policy if exists mezanyati_receipt_insert on storage.objects;
drop policy if exists mezanyati_receipt_delete on storage.objects;
create policy mezanyati_receipt_select on storage.objects for select to authenticated using (
 bucket_id='mezanyati-receipts' and (storage.foldername(name))[1]=(select auth.uid())::text
);
create policy mezanyati_receipt_insert on storage.objects for insert to authenticated with check (
 bucket_id='mezanyati-receipts' and (storage.foldername(name))[1]=(select auth.uid())::text
 and cardinality(storage.foldername(name))=2 and storage.filename(name) ~ '^receipt\.(pdf|jpg|png|webp|heic|heif)$'
 and exists (select 1 from public.transactions t where t.user_id=(select auth.uid()) and t.id::text=(storage.foldername(name))[2])
);
create policy mezanyati_receipt_delete on storage.objects for delete to authenticated using (
 bucket_id='mezanyati-receipts' and (storage.foldername(name))[1]=(select auth.uid())::text
);
notify pgrst, 'reload schema';
commit;
