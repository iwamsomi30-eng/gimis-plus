-- Gimis Chams: depots, users, shared tokens. Run ONCE in Supabase > SQL Editor.
-- Every rule (depot separation, no delete for users, history) is enforced HERE, not in the app.

create table public.depots (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) > 0),
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role text not null default 'user' check (role in ('user','admin','superadmin')),
  depot_id uuid references public.depots(id),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.tokens (
  id uuid primary key default gen_random_uuid(),
  depot_id uuid not null references public.depots(id),
  token text not null,
  chassis text not null,
  permitted_by text not null default '',
  status text not null default 'pending' check (status in ('pending','issued','failed')),
  data jsonb not null default '{}',
  rev int not null default 1,
  added_by uuid, added_by_email text, added_by_name text, added_at timestamptz,
  updated_by_email text, updated_at timestamptz,
  issued_by_email text, issued_marked_at timestamptz,
  deleted_at timestamptz, deleted_by_email text
);
create unique index tokens_one_per_depot on public.tokens (depot_id, token) where deleted_at is null;
create index tokens_sync on public.tokens (depot_id, updated_at);

create table public.history (
  id bigint generated always as identity primary key,
  depot_id uuid not null,
  token_id uuid not null,
  token text not null,
  chassis text not null,
  action text not null,
  by_email text,
  by_name text,
  at timestamptz not null default clock_timestamp()
);
create index history_depot on public.history (depot_id, id desc);

-- One person at a time may issue a given token
create table public.claims (
  token_id uuid primary key references public.tokens(id) on delete cascade,
  user_id uuid not null,
  until timestamptz not null
);

create function public.my_role() returns text language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() and active $$;
create function public.my_depot() returns uuid language sql stable security definer set search_path = public as
$$ select depot_id from profiles where id = auth.uid() and active $$;
create function public.can_use(d uuid) returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(my_role() = 'superadmin' or my_depot() = d, false) $$;

create function public.new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name)
  values (new.id, lower(new.email), coalesce(new.raw_user_meta_data->>'full_name', ''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.new_user();
-- accounts that already existed before this script
insert into public.profiles (id, email) select id, lower(email) from auth.users on conflict do nothing;

create function public.tokens_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare me profiles;
begin
  select * into me from profiles where id = auth.uid() and active;
  if me.id is null then raise exception 'Account is not active'; end if;
  if tg_op = 'INSERT' then
    new.rev := 1;
    new.added_by := me.id; new.added_by_email := me.email; new.added_by_name := me.full_name; new.added_at := clock_timestamp();
    new.deleted_at := null; new.deleted_by_email := null;
    new.issued_by_email := case when new.status = 'issued' then me.email end;
    new.issued_marked_at := case when new.status = 'issued' then clock_timestamp() end;
  else
    if row(new.id, new.depot_id, new.token, new.chassis, new.permitted_by, new.added_by, new.added_by_email, new.added_by_name, new.added_at)
       is distinct from
       row(old.id, old.depot_id, old.token, old.chassis, old.permitted_by, old.added_by, old.added_by_email, old.added_by_name, old.added_at)
    then raise exception 'Saved information cannot be changed'; end if;
    if old.deleted_at is not null then raise exception 'This token was deleted'; end if;
    if new.deleted_at is not null then
      if me.role not in ('admin','superadmin') then raise exception 'Only an admin can delete'; end if;
      new.deleted_at := clock_timestamp(); new.deleted_by_email := me.email;
    else
      new.deleted_by_email := null;
    end if;
    new.rev := old.rev + 1;
    if new.status = 'issued' and old.status <> 'issued' then
      new.issued_by_email := me.email; new.issued_marked_at := clock_timestamp();
    elsif new.status <> 'issued' then
      new.issued_by_email := null; new.issued_marked_at := null;
    else
      new.issued_by_email := old.issued_by_email; new.issued_marked_at := old.issued_marked_at;
    end if;
  end if;
  new.updated_by_email := me.email; new.updated_at := clock_timestamp();
  return new;
end $$;
create trigger tokens_guard before insert or update on public.tokens for each row execute function public.tokens_guard();

create function public.tokens_history() returns trigger language plpgsql security definer set search_path = public as $$
declare a text; me profiles;
begin
  if tg_op = 'INSERT' then a := 'added';
  elsif new.deleted_at is not null then a := 'deleted';
  elsif new.status <> old.status then
    a := case new.status when 'issued' then 'issued' when 'failed' then 'failed to issue' else 'set back to pending' end;
  else return null; end if;
  select * into me from profiles where id = auth.uid();
  insert into history (depot_id, token_id, token, chassis, action, by_email, by_name)
  values (new.depot_id, new.id, new.token, new.chassis, a, me.email, me.full_name);
  return null;
end $$;
create trigger tokens_history after insert or update on public.tokens for each row execute function public.tokens_history();

-- Delete = hide + record who did it. Nothing is erased, and there is no DELETE permission at all.
create function public.delete_tokens(ids uuid[]) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if coalesce(my_role() not in ('admin','superadmin'), true) then raise exception 'Only an admin can delete'; end if;
  update tokens set deleted_at = now() where id = any(ids) and deleted_at is null and can_use(depot_id);
  get diagnostics n = row_count;
  return n;
end $$;

create function public.claim_token(p_id uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists (select 1 from tokens where id = p_id and deleted_at is null and status <> 'issued' and can_use(depot_id)) then return false; end if;
  insert into claims values (p_id, auth.uid(), now() + interval '5 minutes')
  on conflict (token_id) do update set user_id = excluded.user_id, until = excluded.until
    where claims.until < now() or claims.user_id = excluded.user_id;
  get diagnostics n = row_count;
  return n = 1;
end $$;
create function public.release_token(p_id uuid) returns void language sql security definer set search_path = public as
$$ delete from claims where token_id = p_id and user_id = auth.uid() $$;

-- Only the TOP ADMIN gives roles and depots
create function public.set_user(p_user uuid, p_role text, p_depot uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(my_role() <> 'superadmin', true) then raise exception 'Only the top admin can change users'; end if;
  if p_role not in ('user','admin') then raise exception 'Role must be user or admin'; end if;
  update profiles set role = p_role, depot_id = p_depot, active = p_active where id = p_user and role <> 'superadmin';
  if not found then raise exception 'This account cannot be changed'; end if;
end $$;

alter table public.depots enable row level security;
alter table public.profiles enable row level security;
alter table public.tokens enable row level security;
alter table public.history enable row level security;
alter table public.claims enable row level security;

create policy depots_read on public.depots for select to authenticated using (can_use(id));
create policy depots_add on public.depots for insert to authenticated with check (my_role() = 'superadmin');
create policy profiles_read on public.profiles for select to authenticated using (id = auth.uid() or can_use(depot_id));
create policy tokens_read on public.tokens for select to authenticated using (can_use(depot_id));
create policy tokens_add on public.tokens for insert to authenticated with check (can_use(depot_id));
create policy tokens_edit on public.tokens for update to authenticated using (can_use(depot_id)) with check (can_use(depot_id));
create policy history_read on public.history for select to authenticated using (can_use(depot_id));

revoke all on public.depots, public.profiles, public.tokens, public.history, public.claims from anon, authenticated;
grant select, insert on public.depots to authenticated;
grant select on public.profiles, public.history to authenticated;
grant select, insert on public.tokens to authenticated;
grant update (status, data) on public.tokens to authenticated;
revoke execute on all functions in schema public from public, anon;
grant execute on function public.my_role(), public.my_depot(), public.can_use(uuid), public.delete_tokens(uuid[]),
  public.claim_token(uuid), public.release_token(uuid), public.set_user(uuid, text, uuid, boolean) to authenticated;
