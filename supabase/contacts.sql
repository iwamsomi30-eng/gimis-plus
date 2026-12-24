-- Hatua 15-16. Endesha BAADA ya debts.sql. Ni salama kurudia.
create table if not exists public.gimis_tx (
  depot_id uuid not null references public.depots(id), token text not null,
  mv_no text not null default '', institution text not null, requester text not null default '', email text not null default '',
  product text not null default '', litres numeric, price numeric, tx_date date, state text not null default '',
  primary key (depot_id, token)
);
create table if not exists public.institution_emails (
  id uuid primary key default gen_random_uuid(), depot_id uuid not null references public.depots(id),
  institution text not null check (trim(institution) <> ''), name text not null default '',
  email text not null check (email ~ '^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$'), by_name text not null,
  unique (depot_id, institution, email)
);
create table if not exists public.debt_messages (
  id uuid primary key default gen_random_uuid(), debt_id uuid not null references public.debts(id),
  depot_id uuid not null references public.depots(id), institution text not null, email text not null,
  subject text not null, body text not null, amount numeric not null,
  status text not null check (status in ('pending','sent','failed')), by_name text not null, at timestamptz not null default now()
);
do $$ declare t text; begin
  foreach t in array array['gimis_tx','institution_emails','debt_messages'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists depot_only on public.%I', t);
    execute format('create policy depot_only on public.%I to authenticated using (public.can_use(depot_id)) with check (public.can_use(depot_id))', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
grant select, insert, update on public.gimis_tx to authenticated;
grant select, insert, delete on public.institution_emails to authenticated;
grant select, insert, update on public.debt_messages to authenticated;
