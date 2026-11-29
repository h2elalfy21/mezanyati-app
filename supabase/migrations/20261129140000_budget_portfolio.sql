begin;
create table if not exists public.budget_portfolio (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  amount numeric(12,2) check (amount > 0 and amount <> 'NaN'::numeric),
  currency text not null check (currency in ('AED','EGP','SAR','USD')),
  status text not null,
  target_on date,
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  check ((kind = 'commitment' and status in ('planned','confirmed','settled'))
      or (kind = 'investment' and status in ('planned','owned'))),
  check (status = 'planned' or amount is not null)
);
create index if not exists budget_portfolio_owner_kind on public.budget_portfolio(user_id,kind,created_at);
alter table public.budget_portfolio enable row level security;
revoke all on public.budget_portfolio from public, anon, authenticated;
grant select, insert, update on public.budget_portfolio to authenticated;
drop policy if exists budget_portfolio_owner on public.budget_portfolio;
create policy budget_portfolio_owner on public.budget_portfolio for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
notify pgrst, 'reload schema';
commit;
