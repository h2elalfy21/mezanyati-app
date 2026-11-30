begin;

alter table public.family_entries add column if not exists transfer_recorded boolean not null default false;
-- Existing clients insert the original fields only. Transfer classification can be changed only by the RPC.
revoke insert on public.family_entries from authenticated;
grant insert (id,space_id,created_by,kind,amount,currency,occurred_on,description,receipt_data,receipt_type,created_at)
 on public.family_entries to authenticated;

create table if not exists public.family_transfer_links (
 owner_id uuid not null references auth.users(id) on delete cascade,
 request_id uuid not null,
 source_entry_id uuid not null unique references public.family_entries(id) on delete cascade,
 target_entry_id uuid not null unique references public.family_entries(id) on delete cascade,
 primary key(owner_id,request_id),
 check(source_entry_id<>target_entry_id)
);
alter table public.family_transfer_links enable row level security;
revoke all on public.family_transfer_links from public,anon,authenticated;

create or replace function public.family_record_transfer(
 p_request uuid, p_from uuid, p_to uuid, p_amount numeric, p_date date,
 p_existing_out uuid default null, p_existing_in uuid default null
) returns boolean language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_valid integer; v_out uuid; v_in uuid;
begin
 if v_user is null or p_request is null or p_from is null or p_to is null or p_from=p_to
 or p_amount is null or not (p_amount between .01 and 999999999999.99)
 or p_amount<>pg_catalog.trunc(p_amount,2) or p_date is null or not pg_catalog.isfinite(p_date) then
  raise exception 'Invalid transfer';
 end if;
 -- Deterministic lock order serializes concurrent transfers and sharing revocation.
 perform s.id from public.family_spaces s
 where s.id in(p_from,p_to) and s.owner_id=v_user and s.member_id is not null
 and s.accepted_at is not null and s.revoked_at is null order by s.id for update;
 get diagnostics v_valid=row_count;
 if v_valid<>2 then raise exception 'Both accounts must be linked to you'; end if;
 if exists(select 1 from public.family_transfer_links l where l.owner_id=v_user and l.request_id=p_request) then
  if exists(select 1 from public.family_transfer_links l
   join public.family_entries o on o.id=l.source_entry_id join public.family_entries i on i.id=l.target_entry_id
   where l.owner_id=v_user and l.request_id=p_request and o.space_id=p_from and i.space_id=p_to
   and o.amount=p_amount and i.amount=p_amount and o.occurred_on=p_date and i.occurred_on=p_date
   and (p_existing_out is null or o.id=p_existing_out) and (p_existing_in is null or i.id=p_existing_in)) then return true; end if;
  raise exception 'Different transfer for this request';
 end if;
 if p_existing_out is not null then
  update public.family_entries set transfer_recorded=true
   where id=p_existing_out and space_id=p_from and kind='expense' and currency='EGP'
   and occurred_on=p_date and amount=p_amount and not transfer_recorded returning id into v_out;
  if v_out is null then raise exception 'Outgoing entry missing or already linked'; end if;
 else
  if exists(select 1 from public.family_entries where space_id=p_from and kind='expense'
     and currency='EGP' and occurred_on=p_date and amount=p_amount) then
   raise exception 'Matching outgoing entry already exists';
  end if;
  insert into public.family_entries(space_id,created_by,kind,currency,occurred_on,amount,description,transfer_recorded)
   values(p_from,v_user,'expense','EGP',p_date,p_amount,'تحويل عائلي صادر',true) returning id into v_out;
 end if;
 if p_existing_in is not null then
  update public.family_entries set transfer_recorded=true
   where id=p_existing_in and space_id=p_to and kind='allowance' and currency='EGP'
   and occurred_on=p_date and amount=p_amount and not transfer_recorded returning id into v_in;
  if v_in is null then raise exception 'Incoming entry missing or already linked'; end if;
 else
  if exists(select 1 from public.family_entries where space_id=p_to and kind='allowance'
     and currency='EGP' and occurred_on=p_date and amount=p_amount) then
   raise exception 'Matching incoming entry already exists';
  end if;
  insert into public.family_entries(space_id,created_by,kind,currency,occurred_on,amount,description,transfer_recorded)
   values(p_to,v_user,'allowance','EGP',p_date,p_amount,'تحويل عائلي وارد',true) returning id into v_in;
 end if;
 insert into public.family_transfer_links(owner_id,request_id,source_entry_id,target_entry_id)
 values(v_user,p_request,v_out,v_in);
 return true;
end;
$$;
revoke all on function public.family_record_transfer(uuid,uuid,uuid,numeric,date,uuid,uuid) from public,anon,authenticated;
grant execute on function public.family_record_transfer(uuid,uuid,uuid,numeric,date,uuid,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
