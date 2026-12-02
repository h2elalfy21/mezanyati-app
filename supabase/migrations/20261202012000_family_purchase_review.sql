begin;

alter table public.family_entries
 add column if not exists purchase_merchant text,
 add column if not exists purchase_payment text,
 add column if not exists purchase_channel text;
alter table public.family_entries drop constraint if exists family_entry_purchase_details_check;
alter table public.family_entries add constraint family_entry_purchase_details_check check (
 (kind='expense' or (purchase_merchant is null and purchase_payment is null and purchase_channel is null))
 and (purchase_merchant is null or char_length(btrim(purchase_merchant)) between 1 and 100)
 and (purchase_payment is null or purchase_payment in ('cash','card','wallet','bank','other'))
 and (purchase_channel is null or purchase_channel in ('store','delivery','online','other'))
);

create table if not exists public.family_purchase_comments (
 id uuid primary key default gen_random_uuid(),
 entry_id uuid not null references public.family_entries(id) on delete cascade,
 author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 author_side text not null check (author_side in ('owner','member')),
 body text not null check (char_length(btrim(body)) between 1 and 1200 and body ~ '[^[:space:]]'),
 created_at timestamptz not null default now()
);

create index if not exists family_purchase_comment_entry_date
 on public.family_purchase_comments (entry_id,created_at desc,id desc);
alter table public.family_purchase_comments enable row level security;
revoke all on public.family_purchase_comments from public,anon,authenticated;
grant select (id,entry_id,author_side,body,created_at), insert (id,entry_id,author_side,body)
 on public.family_purchase_comments to authenticated;

drop policy if exists family_purchase_comment_read on public.family_purchase_comments;
create policy family_purchase_comment_read on public.family_purchase_comments for select to authenticated using (
 exists (
  select 1 from public.family_entries e join public.family_spaces s on s.id=e.space_id
   where e.id=entry_id and e.kind='expense' and s.accepted_at is not null
   and (s.member_id=(select auth.uid()) or (s.owner_id=(select auth.uid()) and s.revoked_at is null))
 )
);

drop policy if exists family_purchase_comment_write on public.family_purchase_comments;
create policy family_purchase_comment_write on public.family_purchase_comments for insert to authenticated with check (
 author_id=(select auth.uid()) and exists (
  select 1 from public.family_entries e join public.family_spaces s on s.id=e.space_id
   where e.id=entry_id and e.kind='expense' and s.accepted_at is not null and s.revoked_at is null
   and ((author_side='member' and s.member_id=(select auth.uid()))
     or (author_side='owner' and s.owner_id=(select auth.uid())))
 )
);

notify pgrst, 'reload schema';
commit;
