-- New orders ring on kitchen phones too, also when they are locked.

/** Remembers a phone for the person using it. Returns false for anyone who is not logged in. */
create or replace function public.hotel_push_save(p_user uuid, p_token text, p_endpoint text, p_p256dh text, p_auth text) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare who text := private.whoami(p_user, p_token) ->> 'role';
begin
  if who not in ('owner', 'waiter', 'kitchen') then return false; end if;
  insert into private.push_phones values (p_endpoint, p_p256dh, p_auth,
    case when who <> 'owner' then private.hash(p_token) end, case when who = 'owner' then p_user end)
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth,
    token_hash = excluded.token_hash, user_id = excluded.user_id;
  return true;
end $$;

/** Phones to tell about an order: of the person with this name, or of everyone with the role when there is no name. */
drop function public.hotel_push_phones(text);
create function public.hotel_push_phones(p_by text, p_role text default 'waiter') returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', p.endpoint, 'p256dh', p.p256dh, 'auth', p.auth)), '[]')
  from private.push_phones p
  left join private.staff_sessions t on t.token_hash = p.token_hash and t.expires_at > now()
  left join private.staff s on s.id = t.staff_id and s.active and s.role = p_role
  where s.name = p_by or (p_by is null and s.id is not null) or (p_by = 'Owner' and p.user_id is not null)
$$;
revoke execute on function public.hotel_push_phones from public, anon, authenticated;
grant execute on function public.hotel_push_phones to service_role;
