-- Free entry: no depot choosing; every new records user is a Pump Attendant.
-- Run in Supabase > SQL Editor AFTER pin-login.sql. Safe to run again.
insert into public.depots (name) values ('GIMIS') on conflict (name) do nothing;

create or replace function public.default_depot() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.depot_id is null then select id into new.depot_id from depots where name = 'GIMIS'; end if;
  return new;
end $$;
revoke execute on function public.default_depot() from public, anon, authenticated;
drop trigger if exists default_depot on public.profiles;
create trigger default_depot before insert or update on public.profiles for each row execute function public.default_depot();
update public.profiles set depot_id = (select id from public.depots where name = 'GIMIS') where depot_id is null;

alter table public.staff_users alter column job set default 'attendant';
update public.staff_users set job = 'attendant' where job is null;
