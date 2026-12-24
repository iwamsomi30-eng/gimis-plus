-- Endesha MARA MOJA kwenye Supabase > SQL Editor (baada ya schema.sql). Ni salama kuendesha tena.
-- Mtumiaji anachagua depot kutoka orodha ya GIMIS; ikiwa haipo kwenye database, inaongezwa.
create or replace function public.choose_depot_by_name(p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare n text := trim(p_name); d uuid;
begin
  if n is null or length(n) not between 1 and 200 then raise exception 'Choose a depot.'; end if;
  if not exists (select 1 from profiles where id = auth.uid() and active and role <> 'superadmin' and depot_id is null)
  then raise exception 'Your depot cannot be changed here. Ask the top admin.'; end if;
  insert into depots (name) values (n) on conflict (name) do nothing;
  select id into d from depots where name = n;
  update profiles set depot_id = d where id = auth.uid();
end $$;
revoke execute on function public.choose_depot_by_name(text) from public, anon;
grant execute on function public.choose_depot_by_name(text) to authenticated;
