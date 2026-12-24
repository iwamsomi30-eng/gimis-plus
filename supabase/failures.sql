-- Hatua 17-18. Endesha BAADA ya contacts.sql. Ni salama kurudia.
alter table public.debt_messages add column if not exists channel text not null default 'email';
create table if not exists public.reminder_settings (
  depot_id uuid primary key references public.depots(id), data jsonb not null default '{}'
);
create table if not exists public.token_failures (
  depot_id uuid not null references public.depots(id), token text not null, mv_no text not null default '',
  reason text not null default '', institution text not null default '', region text not null default '',
  status text not null default 'new' check (status in ('new','pending_review','notified','awaiting','replacement_received','reprocessing','issued','resolved','escalated')),
  replacement text not null default '', note text not null default '', email text not null default '',
  by_name text not null default '', failed_at timestamptz not null default now(),
  primary key (depot_id, token)
);
create table if not exists public.failure_log (
  id bigint generated always as identity primary key, depot_id uuid not null, token text not null,
  data jsonb not null, at timestamptz not null default now()
);
create table if not exists public.message_templates (
  depot_id uuid not null references public.depots(id), name text not null, subject text not null, body text not null,
  primary key (depot_id, name)
);
create or replace function public.failure_logger() returns trigger language plpgsql security definer set search_path = public as $$
begin insert into failure_log (depot_id, token, data) values (new.depot_id, new.token, to_jsonb(new)); return null; end $$;
drop trigger if exists failure_log_it on public.token_failures;
create trigger failure_log_it after insert or update on public.token_failures for each row execute function public.failure_logger();
do $$ declare t text; begin
  foreach t in array array['reminder_settings','token_failures','failure_log','message_templates'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists depot_only on public.%I', t);
    execute format('create policy depot_only on public.%I to authenticated using (public.can_use(depot_id)) with check (public.can_use(depot_id))', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
grant select, insert, update on public.reminder_settings, public.token_failures, public.message_templates to authenticated;
grant select on public.failure_log to authenticated;
revoke execute on function public.failure_logger() from public, anon, authenticated;
