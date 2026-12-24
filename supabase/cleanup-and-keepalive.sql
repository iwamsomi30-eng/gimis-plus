-- Endesha MARA MOJA kwenye Supabase > SQL Editor (baada ya schema.sql). Ni salama kuendesha tena.

-- 1) Tokens zilizofanikiwa ku-issue zinafutwa kabisa SAA 24 baada ya ku-issue. History inabaki.
--    Kubadilisha muda: badilisha '24 hours' (mfano '7 days', au '0 seconds' = zifutwe kwenye mzunguko unaofuata), kisha endesha tena.
create extension if not exists pg_cron;
select cron.schedule('gpsa-purge-issued', '*/10 * * * *', $job$
  delete from public.tokens where status = 'issued' and issued_marked_at < now() - interval '24 hours'
$job$);

-- 2) Mlango mdogo wa "keep alive" unaoitwa na GitHub Actions. Hauonyeshi data yoyote.
create or replace function public.keep_alive() returns timestamptz
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.depots limit 1;
  return now();
end $$;
revoke execute on function public.keep_alive() from public;
grant execute on function public.keep_alive() to anon, authenticated;
