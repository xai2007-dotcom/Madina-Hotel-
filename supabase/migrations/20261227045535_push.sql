-- Notifications for a locked phone. Each row is one phone that may be told "Table 7 is ready".
-- A row goes away with its login: on log out, a new PIN or a removed waiter.
create table private.push_phones (
  endpoint text primary key check (length(endpoint) < 1000),
  p256dh text not null check (length(p256dh) < 200),
  auth text not null check (length(auth) < 100),
  token_hash text references private.staff_sessions (token_hash) on delete cascade,
  user_id uuid references private.owners (user_id) on delete cascade,
  check (num_nonnulls(token_hash, user_id) = 1)
);
create index push_phones_token on private.push_phones (token_hash);
create index push_phones_user on private.push_phones (user_id);

-- The key pair that signs notifications. The function makes it on first use; the private half never leaves the server.
create table private.push_keys (
  id int primary key default 1 check (id = 1),
  keys jsonb not null
);
alter table private.push_phones enable row level security;
alter table private.push_keys enable row level security;

/** Returns the key pair. If there is none yet, keeps the one offered. */
create function public.hotel_push_keys(p_new jsonb default null) returns jsonb
language plpgsql security definer set search_path = ''
as $$ begin
  if p_new is not null then insert into private.push_keys (keys) values (p_new) on conflict do nothing; end if;
  return (select keys from private.push_keys);
end $$;

/** Remembers a phone for the waiter or owner using it. Returns false for anyone else. */
create function public.hotel_push_save(p_user uuid, p_token text, p_endpoint text, p_p256dh text, p_auth text) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare who text := private.whoami(p_user, p_token) ->> 'role';
begin
  if who not in ('owner', 'waiter') then return false; end if;
  insert into private.push_phones values (p_endpoint, p_p256dh, p_auth,
    case when who = 'waiter' then private.hash(p_token) end, case when who = 'owner' then p_user end)
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth,
    token_hash = excluded.token_hash, user_id = excluded.user_id;
  return true;
end $$;

/** Phones to tell about an order: of the person who took it, or of every waiter for a customer's own order. */
create function public.hotel_push_phones(p_by text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', p.endpoint, 'p256dh', p.p256dh, 'auth', p.auth)), '[]')
  from private.push_phones p
  left join private.staff_sessions t on t.token_hash = p.token_hash and t.expires_at > now()
  left join private.staff s on s.id = t.staff_id and s.active and s.role = 'waiter'
  where s.name = p_by or (p_by is null and s.id is not null) or (p_by = 'Owner' and p.user_id is not null)
$$;

create function public.hotel_push_drop(p_endpoint text) returns void
language sql security definer set search_path = ''
as $$ delete from private.push_phones where endpoint = p_endpoint $$;

revoke execute on function public.hotel_push_keys, public.hotel_push_save, public.hotel_push_phones, public.hotel_push_drop
  from public, anon, authenticated;
grant execute on function public.hotel_push_keys, public.hotel_push_save, public.hotel_push_phones, public.hotel_push_drop to service_role;
