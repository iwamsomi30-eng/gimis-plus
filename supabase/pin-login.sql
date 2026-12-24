-- v5.1.0: bila login; wafanyakazi wa records wanatumia username + PIN. Endesha BAADA ya failures.sql. Ni salama kurudia.
create extension if not exists pgcrypto with schema extensions;
create table if not exists public.staff_users (
  id uuid primary key default gen_random_uuid(), depot_id uuid not null references public.depots(id),
  full_name text not null, username text not null unique, pin_hash text not null,
  job text check (job in ('attendant','supplier','accountant','manager')), active boolean not null default true,
  fails int not null default 0, locked_until timestamptz, created_at timestamptz not null default now()
);
create table if not exists public.staff_sessions (uid uuid primary key, staff_id uuid not null references public.staff_users(id));
alter table public.staff_users enable row level security;
alter table public.staff_sessions enable row level security;
revoke all on public.staff_users, public.staff_sessions from anon, authenticated;

create or replace function public.staff_register(p_name text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare n text := regexp_replace(trim(p_name), '\s+', ' ', 'g'); u text; p text; s uuid;
begin
  if length(n) < 3 then raise exception 'Enter your full name'; end if;
  if my_depot() is null then raise exception 'Choose your depot first'; end if;
  loop
    u := coalesce(nullif(lower(regexp_replace(split_part(n, ' ', 1), '[^A-Za-z]', '', 'g')), ''), 'user') || floor(random() * 9000 + 1000)::int;
    exit when not exists (select 1 from staff_users where username = u);
  end loop;
  p := lpad(((('x' || encode(gen_random_bytes(3), 'hex'))::bit(24)::int) % 1000000)::text, 6, '0');
  insert into staff_users (depot_id, full_name, username, pin_hash) values (my_depot(), n, u, crypt(p, gen_salt('bf'))) returning id into s;
  insert into staff_sessions values (auth.uid(), s) on conflict (uid) do update set staff_id = excluded.staff_id;
  return jsonb_build_object('username', u, 'pin', p);
end $$;

-- inarudisha ujumbe badala ya "raise", ili hesabu ya makosa ihifadhiwe
create or replace function public.staff_login(p_user text, p_pin text) returns text language plpgsql security definer set search_path = public, extensions as $$
declare s staff_users;
begin
  select * into s from staff_users where username = lower(trim(p_user)) and active and depot_id = my_depot() for update;
  if not found then return 'Wrong username or PIN'; end if;
  if s.locked_until > now() then return 'Too many tries. Wait 15 minutes.'; end if;
  if s.pin_hash <> crypt(p_pin, s.pin_hash) then
    update staff_users set fails = (fails + 1) % 5, locked_until = case when fails >= 4 then now() + interval '15 minutes' end where id = s.id;
    return 'Wrong username or PIN';
  end if;
  update staff_users set fails = 0, locked_until = null where id = s.id;
  insert into staff_sessions values (auth.uid(), s.id) on conflict (uid) do update set staff_id = excluded.staff_id;
  return '';
end $$;
create or replace function public.staff_logout() returns void language sql security definer set search_path = public as
$$ delete from staff_sessions where uid = auth.uid() $$;

create or replace function public.my_staff() returns jsonb language sql stable security definer set search_path = public as $$
  select case when my_role() = 'superadmin' then jsonb_build_object('top', true, 'name', 'Admin')
  else (select jsonb_build_object('top', false, 'name', s.full_name, 'role', s.job, 'username', s.username)
        from staff_sessions x join staff_users s on s.id = x.staff_id where x.uid = auth.uid() and s.active and s.depot_id = my_depot()) end $$;
create or replace function public.has_staff() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((my_staff()->>'top')::boolean or my_staff()->>'role' is not null, false) $$;

-- kazi za admin mkuu tu
create or replace function public.staff_list() returns table(id uuid, full_name text, username text, job text, active boolean, depot text)
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(my_role() <> 'superadmin', true) then raise exception 'Admin only'; end if;
  return query select s.id, s.full_name, s.username, s.job, s.active, d.name from staff_users s join depots d on d.id = s.depot_id order by d.name, s.full_name;
end $$;
create or replace function public.staff_set(p_id uuid, p_job text, p_active boolean, p_new_pin boolean default false) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare p text := '';
begin
  if coalesce(my_role() <> 'superadmin', true) then raise exception 'Admin only'; end if;
  update staff_users set job = nullif(p_job, ''), active = p_active where id = p_id;
  if p_new_pin then
    p := lpad(((('x' || encode(gen_random_bytes(3), 'hex'))::bit(24)::int) % 1000000)::text, 6, '0');
    update staff_users set pin_hash = crypt(p, gen_salt('bf')), fails = 0, locked_until = null where id = p_id;
    delete from staff_sessions where staff_id = p_id;
  end if;
  return p;
end $$;

create or replace function public.need_job(variadic jobs text[]) returns void language plpgsql security definer set search_path = public as $$
begin
  if my_role() = 'superadmin' then return; end if;
  if not coalesce(my_staff()->>'role' = any(jobs), false)
  then raise exception 'Your role does not allow this (needed: %)', array_to_string(jobs, ' or '); end if;
end $$;
create or replace function public.job_check() returns trigger language plpgsql security definer set search_path = public as $$
declare was text; st text := to_jsonb(new)->>'status';
begin
  if pg_trigger_depth() > 1 then return new; end if;
  if tg_table_name = 'debt_payments' then perform need_job('accountant','manager');
  elsif tg_table_name in ('debt_messages','reminder_settings') then perform need_job('accountant');
  elsif tg_op = 'INSERT' then perform need_job('attendant','supplier','accountant');
  else
    was := to_jsonb(old)->>'status';
    if st = 'verified' and st <> was then perform need_job('accountant');
    elsif st = 'supplier_approved' and st <> was then perform need_job('supplier');
    elsif st = 'approved' and st <> was then perform need_job('manager');
    elsif st = 'returned' and st <> was then perform need_job(case when was in ('verified','supplier_approved') then 'manager' when tg_table_name = 'debts' then 'accountant' else 'supplier' end);
    elsif tg_table_name = 'daily_reports' and was = 'supplier_approved' and st = 'submitted' then perform need_job('manager');
    elsif tg_table_name = 'debts' and was = 'submitted' then perform need_job('accountant');
    else perform need_job('attendant','supplier','accountant');
    end if;
  end if;
  if to_jsonb(new) ? 'by_name' then new := jsonb_populate_record(new, jsonb_build_object('by_name', my_staff()->>'name')); end if;
  return new;
end $$;

do $$ declare t text; begin
  foreach t in array array['debts','debt_payments','daily_reports','debt_messages','reminder_settings'] loop
    execute format('drop trigger if exists zz_job_check on public.%I', t);
    execute format('create trigger zz_job_check before insert%s on public.%I for each row execute function public.job_check()',
      case when t in ('debts','daily_reports','reminder_settings') then ' or update' else '' end, t);
  end loop;
  -- records zinaonekana tu kwa mwenye PIN na role; token haziguswi
  foreach t in array array['debts','debt_payments','debt_history','daily_reports','report_entries','record_history','debt_messages','reminder_settings',
                           'token_failures','failure_log','message_templates','institution_emails','gimis_tx'] loop
    execute format('drop policy if exists staff_only on public.%I', t);
    execute format('create policy staff_only on public.%I as restrictive to authenticated using (public.has_staff()) with check (public.has_staff())', t);
  end loop;
  -- kama secure.sql iliendeshwa: rudisha hali ya bila login
  for t in select oid::regprocedure::text from pg_proc where proname in ('choose_depot','choose_depot_by_name') and pronamespace = 'public'::regnamespace loop
    execute format('grant execute on function %s to authenticated', t);
  end loop;
end $$;
update public.profiles set active = true where email like 'guest-%';
revoke execute on function public.job_check(), public.need_job(text[]) from public, anon, authenticated;
revoke execute on function public.staff_register(text), public.staff_login(text,text), public.staff_logout(), public.my_staff(), public.has_staff(), public.staff_list(), public.staff_set(uuid,text,boolean,boolean) from public, anon;
grant execute on function public.staff_register(text), public.staff_login(text,text), public.staff_logout(), public.my_staff(), public.has_staff(), public.staff_list(), public.staff_set(uuid,text,boolean,boolean) to authenticated;
