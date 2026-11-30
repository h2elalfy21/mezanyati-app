begin;

create table public.family_spaces (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 member_id uuid references auth.users(id) on delete cascade,
 label text not null check (char_length(trim(label)) between 1 and 80),
 invite_email text,
 invite_code_hash text,
 invite_expires timestamptz,
 accepted_at timestamptz,
 revoked_at timestamptz,
 created_at timestamptz not null default now(),
 check (member_id is null or member_id <> owner_id)
);
create unique index family_active_membership on public.family_spaces(owner_id,member_id)
 where member_id is not null and revoked_at is null;
create unique index family_invite_hash on public.family_spaces(invite_code_hash)
 where invite_code_hash is not null;
create index family_member_lookup on public.family_spaces(member_id);

create table public.family_entries (
 id uuid primary key default gen_random_uuid(),
 space_id uuid not null references public.family_spaces(id) on delete cascade,
 created_by uuid not null default auth.uid() references auth.users(id),
 kind text not null check(kind in ('allowance','expense')),
 amount numeric(14,2) not null check(amount>0),
 currency text not null check(currency in ('EGP','AED','SAR','USD')),
 occurred_on date not null,
 description text not null check(char_length(trim(description)) between 1 and 300),
 receipt_data text,
 receipt_type text,
 created_at timestamptz not null default now(),
 check ((receipt_data is null and receipt_type is null)
 or (receipt_data is not null and receipt_type is not null and kind='expense'
  and receipt_type in ('application/pdf','image/jpeg','image/png','image/webp')
  and char_length(receipt_data) between 4 and 5592408))
);
create index family_entries_space_date on public.family_entries(space_id,occurred_on desc,created_at desc);
alter table public.family_spaces enable row level security;
alter table public.family_entries enable row level security;
revoke all on public.family_spaces,public.family_entries from public,anon,authenticated;
grant select (id,owner_id,member_id,label,accepted_at,revoked_at,invite_expires,created_at)
 on public.family_spaces to authenticated;
grant select,insert on public.family_entries to authenticated;
create policy family_space_participants on public.family_spaces for select to authenticated
 using (owner_id=(select auth.uid()) or member_id=(select auth.uid()));
create policy family_entry_read on public.family_entries for select to authenticated using (
 exists (select 1 from public.family_spaces s where s.id=space_id
  and (s.member_id=(select auth.uid()) or (s.owner_id=(select auth.uid()) and s.accepted_at is not null and s.revoked_at is null)))
);
create policy family_entry_write on public.family_entries for insert to authenticated with check (
 created_by=(select auth.uid()) and exists (select 1 from public.family_spaces s where s.id=space_id
  and s.accepted_at is not null and (
   (kind='expense' and s.member_id=(select auth.uid()))
   or (kind='allowance' and s.revoked_at is null and s.owner_id=(select auth.uid()))
 ))
);

create function public.family_invite(p_label text,p_email text,p_code text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_user uuid := auth.uid(); v_email text := lower(trim(p_email));
begin
 if v_user is null or p_code is null or p_code !~ '^[a-f0-9]{64}$'
    or v_email is null or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or length(v_email)>254 then
  raise exception 'Invalid invitation details';
 end if;
 if exists(select 1 from auth.users where id=v_user and lower(email)=v_email) then
  raise exception 'Cannot invite yourself';
 end if;
 insert into public.family_spaces(owner_id,label,invite_email,invite_code_hash,invite_expires)
 values(v_user,trim(p_label),v_email,encode(pg_catalog.sha256(convert_to(p_code,'UTF8')),'hex'),now()+interval '7 days')
 returning id into v_id;
 return v_id;
end;
$$;
create function public.family_accept(p_code text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_user uuid:=auth.uid(); v_email text;
begin
 if v_user is null or p_code is null or p_code !~ '^[a-f0-9]{64}$' then raise exception 'Invalid or expired invitation'; end if;
 select lower(email) into v_email from auth.users where id=v_user and email_confirmed_at is not null;
 update public.family_spaces set member_id=v_user, accepted_at=now(), invite_email=null, invite_code_hash=null, invite_expires=null
  where invite_code_hash=encode(pg_catalog.sha256(convert_to(p_code,'UTF8')),'hex')
  and invite_email=v_email and owner_id<>v_user and member_id is null and revoked_at is null and invite_expires>now()
  returning id into v_id;
 if v_id is null then raise exception 'Invalid or expired invitation'; end if;
 return v_id;
end;
$$;
create function public.family_revoke(p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 update public.family_spaces set revoked_at=now(),invite_email=null,invite_code_hash=null,invite_expires=null
 where id=p_id and (owner_id=auth.uid() or member_id=auth.uid()) and revoked_at is null;
 return found;
end;
$$;
revoke all on function public.family_invite(text,text,text), public.family_accept(text), public.family_revoke(uuid) from public,anon,authenticated;
grant execute on function public.family_invite(text,text,text), public.family_accept(text), public.family_revoke(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
