-- Madina Hotel. Tables live in a private schema that the web API cannot reach. Everything goes through:
--   hotel_view, hotel_report, hotel_bills   read, called by the app, each checks who is asking
--   hotel_load, hotel_commit, hotel_staff_*  called only by the "hotel" Edge Function, which holds the rules

create schema private;
revoke all on schema private from public;

create table private.hotel (
  id int primary key default 1 check (id = 1),
  rev bigint not null default 1,
  menu_rev bigint not null default 1,
  next_order int not null default 101,
  next_bill int not null default 1,
  next_dish int not null default 0,
  sessions jsonb not null default '{}',
  settings jsonb not null,
  plan text not null default 'starter' check (plan in ('starter', 'growth', 'unlimited')),
  plan_request text check (plan_request in ('starter', 'growth', 'unlimited')),
  daily jsonb not null default '{"day": 0, "count": 0}',
  undo_prices jsonb,
  demo boolean not null default false
);

create table private.dishes (
  id int primary key,
  name text not null,
  price int not null check (price between 1 and 9999),
  veg boolean not null,
  category text not null,
  sold_out boolean not null default false,
  photo text
);

create table private.bills (
  id text primary key,
  no int not null unique,
  table_no int not null,
  subtotal int not null,
  discount int not null check (discount between 0 and subtotal),
  tax int not null check (tax >= 0),
  amount int not null check (amount = subtotal - discount + tax),
  method text not null check (method in ('Cash', 'UPI', 'Card')),
  paid_at timestamptz not null
);
create index bills_paid_at on private.bills (paid_at);

-- An order is open until it has a bill. Lines keep the name and price from the time of sale.
create table private.orders (
  id text primary key,
  no int not null unique,
  table_no int not null,
  lines jsonb not null,
  note text not null default '',
  source text not null check (source in ('Customer', 'Waiter')),
  by_name text,
  status int not null check (status between 0 and 3),
  placed_at timestamptz not null,
  bill_id text references private.bills (id) on delete cascade
);
create index orders_open on private.orders (no) where bill_id is null;
create index orders_bill on private.orders (bill_id);

create table private.calls (
  id text primary key,
  table_no int not null,
  kind text not null check (kind in ('Waiter', 'Bill')),
  at timestamptz not null,
  unique (table_no, kind)
);

create table private.staff (
  id text primary key,
  name text not null,
  role text not null check (role in ('waiter', 'kitchen')),
  pin text not null,
  active boolean not null default true,
  fails int not null default 0,
  locked_until timestamptz
);
create unique index staff_name on private.staff (lower(name));

create table private.staff_sessions (
  token_hash text primary key,
  staff_id text not null references private.staff (id) on delete cascade,
  expires_at timestamptz not null
);
create index staff_sessions_staff on private.staff_sessions (staff_id);

create table private.owners (
  user_id uuid primary key references auth.users (id) on delete cascade
);

-- Second lock, in case the schema is ever exposed: no policies means no access.
alter table private.hotel enable row level security;
alter table private.dishes enable row level security;
alter table private.bills enable row level security;
alter table private.orders enable row level security;
alter table private.calls enable row level security;
alter table private.staff enable row level security;
alter table private.staff_sessions enable row level security;
alter table private.owners enable row level security;

/* Helpers */

create function private.ms(t timestamptz) returns bigint language sql immutable set search_path = ''
as $$ select floor(extract(epoch from t) * 1000)::bigint $$;

create function private.at(ms jsonb) returns timestamptz language sql immutable set search_path = ''
as $$ select to_timestamp((ms #>> '{}')::numeric / 1000.0) $$;

-- Day number in Indian time, the same as dayOf() in the app.
create function private.day(t timestamptz) returns int language sql immutable set search_path = ''
as $$ select floor((extract(epoch from t) + 19800) / 86400)::int $$;

create function private.hash(token text) returns text language sql immutable set search_path = ''
as $$ select encode(sha256(convert_to(token, 'UTF8')), 'hex') $$;

create function private.dish_json(d private.dishes) returns jsonb language sql stable set search_path = ''
as $$ select jsonb_strip_nulls(jsonb_build_object('id', d.id, 'name', d.name, 'price', d.price, 'veg', d.veg,
  'category', d.category, 'soldOut', d.sold_out, 'photo', d.photo)) $$;

create function private.order_json(o private.orders) returns jsonb language sql stable set search_path = ''
as $$ select jsonb_strip_nulls(jsonb_build_object('id', o.id, 'no', o.no, 'table', o.table_no, 'lines', o.lines,
  'note', o.note, 'source', o.source, 'by', o.by_name, 'status', o.status, 'placedAt', private.ms(o.placed_at))) $$;

create function private.call_json(c private.calls) returns jsonb language sql stable set search_path = ''
as $$ select jsonb_build_object('id', c.id, 'table', c.table_no, 'kind', c.kind, 'at', private.ms(c.at)) $$;

create function private.menu_json() returns jsonb language sql stable set search_path = ''
as $$ select coalesce(jsonb_agg(private.dish_json(d) order by d.id), '[]') from private.dishes d $$;

/** Who is asking: the owner by login, staff by token, everyone else is a guest. */
create function private.whoami(p_user uuid, p_token text) returns jsonb language sql stable set search_path = ''
as $$
  select coalesce(
    (select jsonb_build_object('role', 'owner', 'name', 'Owner') from private.owners where user_id = p_user),
    (select jsonb_build_object('role', s.role, 'name', s.name)
     from private.staff_sessions t join private.staff s on s.id = t.staff_id
     where t.token_hash = private.hash(p_token) and t.expires_at > now() and s.active),
    '{"role": "guest", "name": ""}')
$$;

/** Tells every open screen to refresh. Carries only a number, so it is safe on a public channel. */
create function private.ping(p_rev bigint) returns void language sql set search_path = ''
as $$ select realtime.send(jsonb_build_object('rev', p_rev), 'change', 'hotel', false) $$;

/** For the app provider, after payment: select private.set_plan('growth'); */
create function private.set_plan(p_plan text) returns text language plpgsql set search_path = ''
as $$
declare r bigint;
begin
  update private.hotel set plan = p_plan, plan_request = null, rev = rev + 1 where id = 1 returning rev into r;
  perform private.ping(r);
  return p_plan;
end $$;

/* Read: called by the app */

create function public.hotel_view(
  p_token text default null, p_rev bigint default null, p_menu_rev bigint default null, p_table int default null
) returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  h private.hotel;
  me jsonb := private.whoami((select auth.uid()), p_token);
  staff boolean := me ->> 'role' <> 'guest';
  owner boolean := me ->> 'role' = 'owner';
  qr boolean;
begin
  select * into h from private.hotel where id = 1;
  if h.rev = p_rev then return jsonb_build_object('rev', h.rev, 'me', me, 'same', true); end if;
  qr := (h.settings ->> 'qrOrdering')::boolean;
  return jsonb_build_object(
    'rev', h.rev, 'menuRev', h.menu_rev, 'me', me,
    'menu', case when h.menu_rev is distinct from p_menu_rev then private.menu_json() end,
    'settings', case when owner then h.settings
      else h.settings - array['upiId', 'gstin', 'phone', 'receiptNote'] end,
    'sessions', case when staff then h.sessions
      when qr and p_table is not null then jsonb_build_object(p_table, coalesce(h.sessions -> p_table::text, '0')) else '{}' end,
    'orders', (select coalesce(jsonb_agg(private.order_json(o) order by o.no), '[]') from private.orders o
      where o.bill_id is null and (staff or (qr and o.table_no = p_table))),
    'calls', (select coalesce(jsonb_agg(private.call_json(c) order by c.at), '[]') from private.calls c
      where staff or (qr and c.table_no = p_table)),
    'demo', h.demo
  ) || case when owner then jsonb_build_object(
    'plan', h.plan, 'planRequest', h.plan_request, 'daily', h.daily, 'undoPrices', h.undo_prices, 'nextBill', h.next_bill,
    'staff', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'role', s.role, 'active', s.active, 'pin', '')
      order by s.name), '[]') from private.staff s)
  ) else '{}' end;
end $$;

create function private.require_owner() returns void language plpgsql stable set search_path = ''
as $$ begin
  if not exists (select 1 from private.owners where user_id = (select auth.uid())) then
    raise exception 'Only the owner can see this.' using errcode = '42501';
  end if;
end $$;

/** Sales for the last p_days Indian days, or all time when null, plus one total per day for the week chart. */
create function public.hotel_report(p_days int default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  today int := private.day(now());
  since timestamptz := case when p_days is null then '-infinity' else to_timestamp((today - p_days + 1) * 86400.0 - 19800) end;
begin
  perform private.require_owner();
  return (
    with b as (select * from private.bills where paid_at >= since),
    o as (select o.* from private.orders o join b on b.id = o.bill_id),
    l as (select o.id, coalesce(o.by_name, case o.source when 'Customer' then 'Customer phone' else 'Waiter' end) as who,
        x ->> 'name' as dish, (x ->> 'qty')::int as qty, (x ->> 'qty')::int * (x ->> 'price')::int as amount
      from o, jsonb_array_elements(o.lines) x)
    select jsonb_build_object(
      'collected', (select coalesce(sum(amount), 0) from b),
      'bills', (select count(*) from b),
      'methods', (select coalesce(jsonb_object_agg(method, amount), '{}') from (select method, sum(amount) amount from b group by 1) m),
      'top', (select coalesce(jsonb_agg(jsonb_build_object('name', dish, 'qty', qty) order by qty desc, dish), '[]')
        from (select dish, sum(qty) qty from l group by 1 order by 2 desc, 1 limit 6) t),
      'waiters', (select coalesce(jsonb_agg(jsonb_build_object('name', who, 'orders', orders, 'amount', amount) order by amount desc), '[]')
        from (select who, count(distinct id) orders, sum(amount) amount from l group by 1) w),
      'week', (select jsonb_agg(jsonb_build_object('day', d, 'count', n, 'amount', amount) order by d) from (
        select d, count(p.id) n, coalesce(sum(p.amount), 0) amount
        from generate_series(today - 6, today) d
        left join private.bills p on p.paid_at >= to_timestamp((today - 6) * 86400.0 - 19800) and private.day(p.paid_at) = d
        group by d) w)));
end $$;

/** Settled bills, newest first. Pass the last number seen to get the next page. */
create function public.hotel_bills(p_before int default null, p_limit int default 30) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_owner();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'no', b.no, 'table', b.table_no, 'subtotal', b.subtotal,
      'discount', b.discount, 'tax', b.tax, 'amount', b.amount, 'method', b.method, 'paidAt', private.ms(b.paid_at),
      'orders', (select jsonb_agg(private.order_json(o) order by o.no) from private.orders o where o.bill_id = b.id)) order by b.no desc), '[]')
    from (select * from private.bills where p_before is null or no < p_before order by no desc limit least(p_limit, 500)) b);
end $$;

/* Write: called only by the Edge Function */

/** Everything the rules need. Of the settled bills, only the one holding p_order and the latest are included. */
create function public.hotel_load(p_user uuid, p_token text, p_order text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('me', private.whoami(p_user, p_token), 'rev', h.rev, 'state', jsonb_strip_nulls(jsonb_build_object(
    'planRequest', h.plan_request)) || jsonb_build_object(
    'nextOrder', h.next_order, 'nextBill', h.next_bill, 'nextDish', h.next_dish, 'sessions', h.sessions, 'settings', h.settings,
    'plan', h.plan, 'daily', h.daily, 'undoPrices', h.undo_prices, 'demo', h.demo, 'menu', private.menu_json(),
    'orders', (select coalesce(jsonb_agg(private.order_json(o) order by o.no), '[]') from private.orders o where o.bill_id is null),
    'calls', (select coalesce(jsonb_agg(private.call_json(c) order by c.at), '[]') from private.calls c),
    'staff', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'role', s.role, 'active', s.active, 'pin', s.pin)), '[]') from private.staff s),
    'bills', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'orders',
        (select jsonb_agg(jsonb_build_object('id', o.id)) from private.orders o where o.bill_id = b.id))), '[]')
      from private.bills b where b.id = (select bill_id from private.orders where id = p_order)
        or b.no = (select max(no) from private.bills))))
  from private.hotel h where h.id = 1
$$;

/** Saves one change in one transaction, only if nobody else saved since p_rev. Returns false otherwise. */
create function public.hotel_commit(p_rev bigint, p jsonb) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare h jsonb := p -> 'hotel'; r bigint;
begin
  update private.hotel set
    rev = rev + 1,
    menu_rev = menu_rev + (p ->> 'menuChanged')::boolean::int,
    next_order = (h ->> 'nextOrder')::int, next_bill = (h ->> 'nextBill')::int, next_dish = (h ->> 'nextDish')::int,
    sessions = h -> 'sessions', settings = h -> 'settings', plan_request = h ->> 'planRequest', daily = h -> 'daily',
    undo_prices = nullif(h -> 'undoPrices', 'null'), demo = (h ->> 'demo')::boolean
  where id = 1 and rev = p_rev returning rev into r;
  if r is null then return false; end if;

  if (p ->> 'wipe')::boolean then
    delete from private.calls where true;
    delete from private.orders where true;
    delete from private.bills where true;
  end if;

  delete from private.dishes where id in (select x::int from jsonb_array_elements_text(p -> 'dishesGone') x);
  insert into private.dishes
    select (x ->> 'id')::int, x ->> 'name', (x ->> 'price')::int, (x ->> 'veg')::boolean, x ->> 'category', (x ->> 'soldOut')::boolean, x ->> 'photo'
    from jsonb_array_elements(p -> 'dishes') x
    on conflict (id) do update set name = excluded.name, price = excluded.price, veg = excluded.veg,
      category = excluded.category, sold_out = excluded.sold_out, photo = excluded.photo;

  insert into private.bills
    select x ->> 'id', (x ->> 'no')::int, (x ->> 'table')::int, (x ->> 'subtotal')::int, (x ->> 'discount')::int, (x ->> 'tax')::int,
      (x ->> 'amount')::int, x ->> 'method', private.at(x -> 'paidAt')
    from jsonb_array_elements(p -> 'bills') x;

  delete from private.orders where bill_id is null and id in (select jsonb_array_elements_text(p -> 'ordersGone'));
  insert into private.orders
    select x ->> 'id', (x ->> 'no')::int, (x ->> 'table')::int, x -> 'lines', x ->> 'note', x ->> 'source', x ->> 'by',
      (x ->> 'status')::int, private.at(x -> 'placedAt'), x ->> 'billId'
    from jsonb_array_elements(p -> 'orders') x
    on conflict (id) do update set status = excluded.status, bill_id = excluded.bill_id;

  delete from private.calls where id in (select jsonb_array_elements_text(p -> 'callsGone'));
  insert into private.calls
    select x ->> 'id', (x ->> 'table')::int, x ->> 'kind', private.at(x -> 'at') from jsonb_array_elements(p -> 'calls') x;

  delete from private.staff where id in (select jsonb_array_elements_text(p -> 'staffGone'));
  -- A new PIN logs that person out everywhere.
  delete from private.staff_sessions t using private.staff s, jsonb_array_elements(p -> 'staff') x
    where t.staff_id = s.id and s.id = x ->> 'id' and s.pin <> x ->> 'pin';
  insert into private.staff (id, name, role, pin, active)
    select x ->> 'id', x ->> 'name', x ->> 'role', x ->> 'pin', (x ->> 'active')::boolean from jsonb_array_elements(p -> 'staff') x
    on conflict (id) do update set name = excluded.name, role = excluded.role, pin = excluded.pin, active = excluded.active,
      fails = 0, locked_until = null;

  perform private.ping(r);
  return true;
end $$;

/** Counts the try before the PIN is checked, so guesses sent together are all counted. Five wrong tries lock for 5 minutes. */
create function public.hotel_staff_try(p_name text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare s private.staff;
begin
  update private.staff set
    fails = case when locked_until < now() then 1 else fails + 1 end,
    locked_until = case when locked_until < now() then null when fails + 1 >= 5 then now() + interval '5 minutes' end
  where lower(name) = lower(trim(p_name)) and active and (locked_until is null or locked_until < now())
  returning * into s;
  if s.id is null then
    return jsonb_build_object('locked', exists (select 1 from private.staff where lower(name) = lower(trim(p_name)) and locked_until > now()));
  end if;
  return jsonb_build_object('id', s.id, 'pin', s.pin);
end $$;

create function public.hotel_staff_session(p_staff text, p_token text) returns void
language plpgsql security definer set search_path = ''
as $$ begin
  update private.staff set fails = 0, locked_until = null where id = p_staff;
  delete from private.staff_sessions where expires_at < now();
  insert into private.staff_sessions values (private.hash(p_token), p_staff, now() + interval '30 days');
end $$;

create function public.hotel_staff_logout(p_token text) returns void
language sql security definer set search_path = ''
as $$ delete from private.staff_sessions where token_hash = private.hash(p_token) $$;

/* Who may call what */
revoke execute on all functions in schema private from public;
revoke execute on function public.hotel_view, public.hotel_report, public.hotel_bills, public.hotel_load, public.hotel_commit,
  public.hotel_staff_try, public.hotel_staff_session, public.hotel_staff_logout from public, anon, authenticated;
grant execute on function public.hotel_view, public.hotel_staff_logout to anon, authenticated;
grant execute on function public.hotel_report, public.hotel_bills to authenticated;
grant execute on function public.hotel_load, public.hotel_commit, public.hotel_staff_try, public.hotel_staff_session to service_role;
