-- Hatua 3: database ya kumbukumbu. Endesha kwenye Supabase > SQL Editor BAADA ya schema.sql. Ni salama kuendesha tena.
-- Haihusiani na tokens: usafi wa masaa 24 hauzigusi rekodi hizi.
create table if not exists public.daily_reports (
  id uuid primary key default gen_random_uuid(),
  serial_no bigint generated always as identity unique,
  depot_id uuid not null references public.depots(id),
  report_date date not null default (now() at time zone 'Africa/Dar_es_Salaam')::date,
  region text not null default '', pump_no text not null default '', tank_no text not null default '',
  opening_meter numeric, closing_meter numeric, opening_balance numeric, closing_balance numeric,
  gimis_balance numeric, receipts numeric,
  status text not null default 'draft' check (status in ('draft','submitted','returned','supplier_approved','approved')),
  prepared_by_name text not null default '', prepared_signature text not null default '', prepared_date date, prepared_remarks text not null default '',
  checked_by_name text not null default '', checked_signature text not null default '', checked_date date, checked_remarks text not null default '',
  return_note text not null default '',
  by_name text not null check (length(trim(by_name)) > 0), by_role text not null check (by_role in ('attendant','supplier','manager','accountant')),
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), submitted_at timestamptz,
  unique (depot_id, report_date, pump_no),
  check (status = 'draft' or (trim(prepared_by_name) <> '' and prepared_signature <> '' and prepared_date is not null))
);
create table if not exists public.report_entries (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.daily_reports(id),
  sn int not null check (sn > 0),
  pe text not null, mv_no text not null, token text not null, qty numeric not null check (qty > 0),
  driver_name text not null default '', driver_phone text not null default '', signature text not null default '',
  by_name text not null check (length(trim(by_name)) > 0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (report_id, sn)
);
create table if not exists public.record_history (
  id bigint generated always as identity primary key,
  report_id uuid not null, kind text not null, action text not null, data jsonb not null,
  user_id uuid, at timestamptz not null default clock_timestamp()
);
create index if not exists daily_reports_list on public.daily_reports (depot_id, report_date desc);
create index if not exists report_entries_token on public.report_entries (token);
create index if not exists report_entries_mv on public.report_entries (mv_no);
create index if not exists record_history_report on public.record_history (report_id, id);

create or replace function public.report_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.status := 'draft'; new.submitted_at := null; new.created_by := auth.uid(); new.created_at := now();
    return new;
  end if;
  if (new.id, new.depot_id, new.created_by, new.created_at) is distinct from (old.id, old.depot_id, old.created_by, old.created_at)
  then raise exception 'This information cannot be changed'; end if;
  if old.status = 'approved' then raise exception 'An approved report cannot be changed'; end if;
  if new.status <> old.status and not (
       (old.status in ('draft','returned') and new.status = 'submitted')
    or (old.status = 'submitted' and new.status in ('returned','supplier_approved'))
    or (old.status = 'supplier_approved' and new.status in ('submitted','returned','approved')))   -- Manager anarudisha kwa Mgavi
  then raise exception 'A % report cannot become %', old.status, new.status; end if;
  -- after submit, the figures and Prepared By are frozen
  if old.status in ('submitted','supplier_approved') and
     (to_jsonb(new) - '{status,return_note,checked_by_name,checked_signature,checked_date,checked_remarks,by_name,by_role,updated_at}'::text[])
     is distinct from
     (to_jsonb(old) - '{status,return_note,checked_by_name,checked_signature,checked_date,checked_remarks,by_name,by_role,updated_at}'::text[])
  then raise exception 'A submitted report must be returned before it can be edited'; end if;
  if new.status = 'submitted' and old.status in ('draft','returned') then
    if not exists (select 1 from report_entries where report_id = new.id) then raise exception 'Add at least one customer before submitting'; end if;
    new.submitted_at := now();
  end if;
  return new;
end $$;

create or replace function public.entry_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare s text;
begin
  if tg_op = 'UPDATE' and new.report_id <> old.report_id then raise exception 'A customer cannot be moved to another report'; end if;
  select status into s from daily_reports where id = case when tg_op = 'DELETE' then old.report_id else new.report_id end for update;
  if s not in ('draft','returned') then raise exception 'This report is already submitted'; end if;
  if tg_op = 'DELETE' then return old; end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.record_log() returns trigger language plpgsql security definer set search_path = public as $$
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
begin
  insert into record_history (report_id, kind, action, data, user_id)
  values (coalesce(r->>'report_id', r->>'id')::uuid, tg_table_name, lower(tg_op), r - '{signature,prepared_signature,checked_signature}'::text[], auth.uid());
  return null;
end $$;

drop trigger if exists report_guard on public.daily_reports;
create trigger report_guard before insert or update on public.daily_reports for each row execute function public.report_guard();
drop trigger if exists entry_guard on public.report_entries;
create trigger entry_guard before insert or update or delete on public.report_entries for each row execute function public.entry_guard();
drop trigger if exists report_log on public.daily_reports;
create trigger report_log after insert or update on public.daily_reports for each row execute function public.record_log();
drop trigger if exists entry_log on public.report_entries;
create trigger entry_log after insert or update or delete on public.report_entries for each row execute function public.record_log();

alter table public.daily_reports enable row level security;
alter table public.report_entries enable row level security;
alter table public.record_history enable row level security;
drop policy if exists reports_all on public.daily_reports;
create policy reports_all on public.daily_reports to authenticated using (public.can_use(depot_id)) with check (public.can_use(depot_id));
drop policy if exists entries_all on public.report_entries;
create policy entries_all on public.report_entries to authenticated
  using (exists (select 1 from public.daily_reports d where d.id = report_id and public.can_use(d.depot_id)))
  with check (exists (select 1 from public.daily_reports d where d.id = report_id and public.can_use(d.depot_id)));
drop policy if exists history_of_records on public.record_history;
create policy history_of_records on public.record_history for select to authenticated
  using (exists (select 1 from public.daily_reports d where d.id = report_id and public.can_use(d.depot_id)));

revoke all on public.daily_reports, public.report_entries, public.record_history from anon, authenticated;
grant select, insert, update on public.daily_reports to authenticated;          -- ripoti hazifutwi
grant select, insert, update, delete on public.report_entries to authenticated; -- kufuta: ripoti ikiwa draft/returned tu
grant select on public.record_history to authenticated;
revoke execute on function public.report_guard(), public.entry_guard(), public.record_log() from public, anon, authenticated;
