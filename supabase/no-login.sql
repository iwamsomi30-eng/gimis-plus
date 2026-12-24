-- Majaribio bila login. Endesha MARA MOJA kwenye Supabase > SQL Editor. Ni salama kuendesha tena.
-- Akaunti ya "guest" haina email, kwa hiyo tunaipa jina la muda.
create or replace function public.new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name)
  values (new.id, coalesce(lower(new.email), 'guest-' || left(new.id::text, 8)), coalesce(new.raw_user_meta_data->>'full_name', ''));
  return new;
end $$;
