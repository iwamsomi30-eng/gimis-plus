-- Endesha MARA MOJA kwenye Supabase > SQL Editor (baada ya schema.sql). Ni salama kuendesha tena.
-- Mtumiaji mpya anachagua depot yake mwenyewe, bila kusubiri admin.

-- Kila akaunti iliyo active inaona majina ya depot, ili achague
drop policy if exists depots_read on public.depots;
create policy depots_read on public.depots for select to authenticated using (public.my_role() is not null);

-- Anachagua mara moja tu; kubadilisha baadaye ni kwa top admin
create or replace function public.choose_depot(p_depot uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update profiles set depot_id = p_depot
   where id = auth.uid() and active and role <> 'superadmin' and depot_id is null and p_depot is not null;
  if not found then raise exception 'Your depot cannot be changed here. Ask the top admin.'; end if;
end $$;
revoke execute on function public.choose_depot(uuid) from public, anon;
grant execute on function public.choose_depot(uuid) to authenticated;
