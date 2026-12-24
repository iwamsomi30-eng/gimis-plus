-- Hatua 13-14: madeni na malipo. Endesha BAADA ya schema.sql na records.sql. Ni salama kurudia.
create table if not exists public.debts (
  id uuid primary key default gen_random_uuid(),
  debt_no bigint generated always as identity unique,
  depot_id uuid not null references public.depots(id),
  debt_date date not null, due_date date not null,
  region text not null default '',
  pe text not null check (trim(pe) <> ''),
  driver_name text not null check (trim(driver_name) <> ''), driver_phone text not null check (trim(driver_phone) <> ''),
  driver_email text not null default '',
  mv_no text not null check (trim(mv_no) <> ''),
  cio_name text not null default '', transport_officer text not null default '',
  qty numeric(12,2) not null check (qty > 0), price numeric(12,2) not null check (price > 0),
  total numeric(14,2) generated always as (round(qty * price, 2)) stored,
  paid_before numeric(14,2) not null default 0 check (paid_before >= 0),
  paid numeric(14,2) not null default 0,
  token_ref text not null check (trim(token_ref) <> ''), remarks text not null default '',
  status text not null default 'draft' check (status in ('draft','submitted','returned','verified','approved')),
  return_note text not null default '',
  by_name text not null check (trim(by_name) <> ''), by_role text not null check (by_role in ('attendant','supplier','manager','accountant')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (paid <= round(qty * price, 2)), check (due_date >= debt_date),
  unique (depot_id, token_ref)
);
create table if not exists public.debt_payments (
  id uuid primary key default gen_random_uuid(),
  debt_id uuid not null references public.debts(id),
  paid_on date not null, amount numeric(14,2) not null check (amount > 0),
  reference text not null check (trim(reference) <> ''),
  by_name text not null, created_at timestamptz not null default now(),
  unique (debt_id, reference)
);
create table if not exists public.debt_history (
  id bigint generated always as identity primary key,
  debt_id uuid not null, data jsonb not null, user_id uuid, at timestamptz not null default clock_timestamp()
);

create or replace function public.debt_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare flow text[] := '{status,return_note,by_name,by_role,paid,updated_at}';
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then new.status := 'draft'; new.paid := new.paid_before; return new; end if;
  if pg_trigger_depth() > 1 then return new; end if;   -- salio kutoka debt_payments
  new.paid := old.paid;
  if new.depot_id <> old.depot_id then raise exception 'The depot cannot be changed'; end if;
  if old.status = 'approved' then raise exception 'An approved debt cannot be changed'; end if;
  if new.status <> old.status and not (
       (old.status in ('draft','returned') and new.status = 'submitted')
    or (old.status = 'submitted' and new.status in ('verified','returned'))
    or (old.status = 'verified' and new.status in ('approved','returned')))
  then raise exception 'A % debt cannot become %', old.status, new.status; end if;
  -- verified: figures are frozen; draft/submitted/returned may be corrected (Accountant)
  if old.status = 'verified' and (to_jsonb(new) - flow - 'total') is distinct from (to_jsonb(old) - flow - 'total')
  then raise exception 'Return the debt before editing it'; end if;
  if old.status in ('draft','returned','submitted') then new.paid := new.paid_before; end if;
  return new;
end $$;

create or replace function public.payment_add() returns trigger language plpgsql security definer set search_path = public as $$
declare d public.debts;
begin
  select * into d from debts where id = new.debt_id for update;
  if d.status <> 'approved' then raise exception 'Payments are recorded on approved debts only'; end if;
  if new.amount > d.total - d.paid then raise exception 'Payment is more than the balance of %', d.total - d.paid; end if;
  update debts set paid = paid + new.amount where id = d.id;
  return new;
end $$;

create or replace function public.debt_log() returns trigger language plpgsql security definer set search_path = public as $$
begin insert into debt_history (debt_id, data, user_id) values (new.id, to_jsonb(new), auth.uid()); return null; end $$;

drop trigger if exists debt_guard on public.debts;
create trigger debt_guard before insert or update on public.debts for each row execute function public.debt_guard();
drop trigger if exists debt_log on public.debts;
create trigger debt_log after insert or update on public.debts for each row execute function public.debt_log();
drop trigger if exists payment_add on public.debt_payments;
create trigger payment_add before insert on public.debt_payments for each row execute function public.payment_add();

alter table public.debts enable row level security;
alter table public.debt_payments enable row level security;
alter table public.debt_history enable row level security;
drop policy if exists debts_all on public.debts;
create policy debts_all on public.debts to authenticated using (public.can_use(depot_id)) with check (public.can_use(depot_id));
drop policy if exists payments_all on public.debt_payments;
create policy payments_all on public.debt_payments to authenticated
  using (exists (select 1 from public.debts d where d.id = debt_id and public.can_use(d.depot_id)))
  with check (exists (select 1 from public.debts d where d.id = debt_id and public.can_use(d.depot_id)));
drop policy if exists debt_history_read on public.debt_history;
create policy debt_history_read on public.debt_history for select to authenticated
  using (exists (select 1 from public.debts d where d.id = debt_id and public.can_use(d.depot_id)));
revoke all on public.debts, public.debt_payments, public.debt_history from anon, authenticated;
grant select, insert, update on public.debts to authenticated;          -- madeni hayafutwi
grant select, insert on public.debt_payments to authenticated;          -- malipo hayabadilishwi
grant select on public.debt_history to authenticated;
revoke execute on function public.debt_guard(), public.payment_add(), public.debt_log() from public, anon, authenticated;
