-- Username = the name the user typed. Password = first name + unique 6-digit number.
-- Run in Supabase > SQL Editor AFTER pin-login.sql and free-entry.sql. Safe to run again.
-- (If pin-login.sql is ever run again, run this file again after it.)

create or replace function public.make_password(p_name text) returns text language sql volatile security definer set search_path = public, extensions as $$
  select coalesce(nullif(initcap(regexp_replace(split_part(trim(p_name), ' ', 1), '[^A-Za-z]', '', 'g')), ''), 'User')
         || lpad(((('x' || encode(gen_random_bytes(3), 'hex'))::bit(24)::int) % 1000000)::text, 6, '0')
$$;
revoke execute on function public.make_password(text) from public, anon, authenticated;

create or replace function public.staff_register(p_name text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare n text := regexp_replace(trim(p_name), '\s+', ' ', 'g'); p text; s uuid;
begin
  if coalesce(length(n), 0) < 3 then raise exception 'Enter your full name'; end if;
  if my_depot() is null then raise exception 'The server is not ready: run free-entry.sql'; end if;
  if exists (select 1 from staff_users where lower(username) = lower(n)) then
    raise exception 'This name is already registered. Log in with your password, or ask the Admin for a new one.';
  end if;
  p := make_password(n);
  insert into staff_users (depot_id, full_name, username, pin_hash) values (my_depot(), n, n, crypt(p, gen_salt('bf'))) returning id into s;
  insert into staff_sessions values (auth.uid(), s) on conflict (uid) do update set staff_id = excluded.staff_id;
  return jsonb_build_object('username', n, 'pin', p);
end $$;

create or replace function public.staff_login(p_user text, p_pin text) returns text language plpgsql security definer set search_path = public, extensions as $$
declare s staff_users;
begin
  select * into s from staff_users where lower(username) = lower(regexp_replace(trim(p_user), '\s+', ' ', 'g')) and active and depot_id = my_depot() for update;
  if not found then return 'Wrong username or password'; end if;
  if s.locked_until > now() then return 'Too many tries. Wait 15 minutes.'; end if;
  if s.pin_hash <> crypt(trim(p_pin), s.pin_hash) then
    update staff_users set fails = (fails + 1) % 5, locked_until = case when fails >= 4 then now() + interval '15 minutes' end where id = s.id;
    return 'Wrong username or password';
  end if;
  update staff_users set fails = 0, locked_until = null where id = s.id;
  insert into staff_sessions values (auth.uid(), s.id) on conflict (uid) do update set staff_id = excluded.staff_id;
  return '';
end $$;

create or replace function public.staff_set(p_id uuid, p_job text, p_active boolean, p_new_pin boolean default false) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare p text := '';
begin
  if coalesce(my_role() <> 'superadmin', true) then raise exception 'Admin only'; end if;
  update staff_users set job = coalesce(nullif(p_job, ''), 'attendant'), active = p_active where id = p_id;
  if p_new_pin then
    select make_password(full_name) into p from staff_users where id = p_id;
    update staff_users set pin_hash = crypt(p, gen_salt('bf')), fails = 0, locked_until = null where id = p_id;
    delete from staff_sessions where staff_id = p_id;
  end if;
  return p;
end $$;

-- Token history: only admins can read it (the History button is hidden for everyone else).
drop policy if exists history_read on public.history;
create policy history_read on public.history for select to authenticated
  using (public.can_use(depot_id) and public.my_role() in ('admin', 'superadmin'));
