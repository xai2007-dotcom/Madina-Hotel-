-- Cancelled and corrected bills, counter orders in the kitchen, and catering bookings paid in parts.
alter table private.bills add column cancelled jsonb, add column replaces int, add column booking jsonb;
alter table private.bills drop constraint bills_method_check;
alter table private.bills add constraint bills_method_check check (method in ('Cash', 'UPI', 'Card', 'Swiggy', 'Zomato', 'Mixed'));

-- Catering for a later day. All details are in data, as the app reads them. When it is delivered a bill with the same id is made.
create table private.bookings (
  id text primary key,
  status text not null check (status in ('open', 'done', 'cancelled')),
  data jsonb not null
);
create index bookings_live on private.bookings (status) where status <> 'done';
alter table private.bookings enable row level security;

-- Goes up when money changed, so the owner's reports know when to read again.
alter table private.hotel add column money_rev bigint not null default 0;

-- A paid counter order stays open for the kitchen until it is handed over.
create index orders_kitchen on private.orders (no) where status < 3;

create or replace function private.order_json(o private.orders) returns jsonb language sql stable set search_path = ''
as $$ select jsonb_strip_nulls(jsonb_build_object('id', o.id, 'no', o.no, 'table', o.table_no, 'online', o.online, 'lines', o.lines,
  'note', o.note, 'source', o.source, 'by', o.by_name, 'status', o.status, 'placedAt', private.ms(o.placed_at), 'billId', o.bill_id)) $$;

/** Orders someone still has to serve or be paid for. */
create function private.is_open(o private.orders) returns boolean language sql stable set search_path = ''
as $$ select o.bill_id is null or (o.status < 3 and exists (select 1 from private.bills b where b.id = o.bill_id and b.cancelled is null)) $$;

create function private.bill_json(b private.bills) returns jsonb language sql stable set search_path = ''
as $$ select jsonb_strip_nulls(jsonb_build_object('id', b.id, 'no', b.no, 'table', b.table_no, 'subtotal', b.subtotal,
  'discount', b.discount, 'tax', b.tax, 'amount', b.amount, 'method', b.method, 'paidAt', private.ms(b.paid_at),
  'cancelled', b.cancelled, 'replaces', b.replaces, 'booking', b.booking))
  || jsonb_build_object('orders', (select coalesce(jsonb_agg(private.order_json(o) order by o.no), '[]') from private.orders o where o.bill_id = b.id)) $$;

/** Each time money came in or was given back. Cancelled bills count nowhere. */
create function private.money() returns table (at timestamptz, method text, amount int) language sql stable set search_path = ''
as $$
  select paid_at, method, amount from private.bills where cancelled is null and booking is null
  union all
  select private.at(p -> 'at'), p ->> 'method', (p ->> 'amount')::int
  from private.bookings k cross join jsonb_array_elements(k.data -> 'payments') p
  where not exists (select 1 from private.bills b where b.id = k.id and b.cancelled is not null)
$$;

create or replace function public.hotel_view(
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
      where (o.bill_id is null or o.status < 3) and private.is_open(o) and (staff or (qr and p_table > 0 and o.table_no = p_table and o.bill_id is null))),
    'calls', (select coalesce(jsonb_agg(private.call_json(c) order by c.at), '[]') from private.calls c
      where staff or (qr and c.table_no = p_table)),
    -- Staff need to know what to cook and when. Money and phone numbers are for the owner.
    'bookings', case when owner then (select coalesce(jsonb_agg(k.data), '[]') from private.bookings k where k.status <> 'done')
      when staff then (select coalesce(jsonb_agg(k.data - array['phone', 'subtotal', 'discount', 'tax', 'amount'] || jsonb_build_object('payments', '[]'::jsonb,
          'lines', (select jsonb_agg(l - 'price') from jsonb_array_elements(k.data -> 'lines') l))), '[]')
        from private.bookings k where k.status = 'open')
      else '[]' end,
    'demo', h.demo
  ) || case when owner then jsonb_build_object(
    'plan', h.plan, 'planRequest', h.plan_request, 'daily', h.daily, 'undoPrices', h.undo_prices, 'nextBill', h.next_bill, 'moneyRev', h.money_rev,
    'staff', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'role', s.role, 'active', s.active, 'pin', '')
      order by s.name), '[]') from private.staff s)
  ) else '{}' end;
end $$;

create or replace function public.hotel_report(p_days int default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  today int := private.day(now());
  since timestamptz := case when p_days is null then '-infinity' else to_timestamp((today - p_days + 1) * 86400.0 - 19800) end;
begin
  perform private.require_owner();
  return (
    with b as (select * from private.bills where paid_at >= since and cancelled is null),
    m as (select * from private.money() where at >= since),
    o as (select o.* from private.orders o join b on b.id = o.bill_id),
    l as (select o.id, o.online, coalesce(o.by_name, case o.source when 'Customer' then 'Customer phone' else 'Waiter' end) as who,
        x ->> 'name' as dish, (x ->> 'qty')::int as qty, (x ->> 'qty')::int * (x ->> 'price')::int as amount
      from o, jsonb_array_elements(o.lines) x)
    select jsonb_build_object(
      'collected', (select coalesce(sum(amount), 0) from m),
      'billed', (select coalesce(sum(amount), 0) from b),
      'bills', (select count(*) from b),
      'methods', (select coalesce(jsonb_object_agg(method, amount), '{}') from (select method, sum(amount) amount from m group by 1) t),
      'top', (select coalesce(jsonb_agg(jsonb_build_object('name', dish, 'qty', qty) order by qty desc, dish), '[]')
        from (select dish, sum(qty) qty from l group by 1 order by 2 desc, 1 limit 6) t),
      'waiters', (select coalesce(jsonb_agg(jsonb_build_object('name', who, 'orders', orders, 'amount', amount) order by amount desc), '[]')
        from (select who, count(distinct id) orders, sum(amount) amount from l where online is null group by 1) w),
      'week', (select jsonb_agg(jsonb_build_object('day', d, 'count', n, 'amount', a) order by d) from (
        select d,
          (select count(*) from private.bills x where x.cancelled is null and x.paid_at >= to_timestamp((today - 6) * 86400.0 - 19800) and private.day(x.paid_at) = d) n,
          (select coalesce(sum(x.amount), 0) from private.money() x where private.day(x.at) = d) a
        from generate_series(today - 6, today) d) w)));
end $$;

create or replace function public.hotel_bills(p_before int default null, p_limit int default 30) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_owner();
  return (select coalesce(jsonb_agg(private.bill_json(b) order by b.no desc), '[]')
    from (select * from private.bills where p_before is null or no < p_before order by no desc limit least(p_limit, 500)) b);
end $$;

/** Everything the rules need. Of the bills: the one with or holding p_order, p_bill, and the latest. */
drop function public.hotel_load(uuid, text, text);
create function public.hotel_load(p_user uuid, p_token text, p_order text, p_bill text default null) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('me', private.whoami(p_user, p_token), 'rev', h.rev, 'state', jsonb_strip_nulls(jsonb_build_object(
    'planRequest', h.plan_request)) || jsonb_build_object(
    'nextOrder', h.next_order, 'nextBill', h.next_bill, 'nextDish', h.next_dish, 'sessions', h.sessions, 'settings', h.settings,
    'plan', h.plan, 'daily', h.daily, 'undoPrices', h.undo_prices, 'demo', h.demo, 'menu', private.menu_json(),
    'orders', (select coalesce(jsonb_agg(private.order_json(o) order by o.no), '[]') from private.orders o
      where (o.bill_id is null or o.status < 3) and private.is_open(o)),
    'calls', (select coalesce(jsonb_agg(private.call_json(c) order by c.at), '[]') from private.calls c),
    'staff', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'role', s.role, 'active', s.active, 'pin', s.pin)), '[]') from private.staff s),
    'bookings', (select coalesce(jsonb_agg(k.data), '[]') from private.bookings k where k.status = 'open' or k.id = p_order),
    'bills', (select coalesce(jsonb_agg(private.bill_json(b)), '[]')
      from private.bills b where b.id in (p_order, p_bill) or b.id = (select bill_id from private.orders where id = p_order)
        or b.no = (select max(no) from private.bills))))
  from private.hotel h where h.id = 1
$$;

create or replace function public.hotel_commit(p_rev bigint, p jsonb) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare h jsonb := p -> 'hotel'; r bigint;
begin
  update private.hotel set
    rev = rev + 1,
    menu_rev = menu_rev + (p ->> 'menuChanged')::boolean::int,
    money_rev = money_rev + ((p ->> 'wipe')::boolean or jsonb_array_length(p -> 'bills') > 0
      or jsonb_array_length(coalesce(p -> 'billsCancelled', '[]')) > 0 or jsonb_array_length(coalesce(p -> 'bookings', '[]')) > 0)::int,
    next_order = (h ->> 'nextOrder')::int, next_bill = (h ->> 'nextBill')::int, next_dish = (h ->> 'nextDish')::int,
    sessions = h -> 'sessions', settings = h -> 'settings', plan_request = h ->> 'planRequest', daily = h -> 'daily',
    undo_prices = nullif(h -> 'undoPrices', 'null'), demo = (h ->> 'demo')::boolean
  where id = 1 and rev = p_rev returning rev into r;
  if r is null then return false; end if;

  if (p ->> 'wipe')::boolean then
    delete from private.calls where true;
    delete from private.orders where true;
    delete from private.bills where true;
    delete from private.bookings where true;
  end if;

  delete from private.dishes where id in (select x::int from jsonb_array_elements_text(p -> 'dishesGone') x);
  insert into private.dishes (id, name, price, veg, category, sold_out, photo, half)
    select (x ->> 'id')::int, x ->> 'name', (x ->> 'price')::int, (x ->> 'veg')::boolean, x ->> 'category', (x ->> 'soldOut')::boolean, x ->> 'photo', (x ->> 'half')::int
    from jsonb_array_elements(p -> 'dishes') x
    on conflict (id) do update set name = excluded.name, price = excluded.price, veg = excluded.veg,
      category = excluded.category, sold_out = excluded.sold_out, photo = excluded.photo, half = excluded.half;

  update private.bills b set cancelled = x -> 'cancelled'
    from jsonb_array_elements(coalesce(p -> 'billsCancelled', '[]')) x where b.id = x ->> 'id' and b.cancelled is null;
  insert into private.bills (id, no, table_no, subtotal, discount, tax, amount, method, paid_at, cancelled, replaces, booking)
    select x ->> 'id', (x ->> 'no')::int, (x ->> 'table')::int, (x ->> 'subtotal')::int, (x ->> 'discount')::int, (x ->> 'tax')::int,
      (x ->> 'amount')::int, x ->> 'method', private.at(x -> 'paidAt'), x -> 'cancelled', (x ->> 'replaces')::int, x -> 'booking'
    from jsonb_array_elements(p -> 'bills') x;

  delete from private.orders where bill_id is null and id in (select jsonb_array_elements_text(p -> 'ordersGone'));
  insert into private.orders (id, no, table_no, lines, note, source, by_name, status, placed_at, bill_id, online)
    select x ->> 'id', (x ->> 'no')::int, (x ->> 'table')::int, x -> 'lines', x ->> 'note', x ->> 'source', x ->> 'by',
      (x ->> 'status')::int, private.at(x -> 'placedAt'), x ->> 'billId', x -> 'online'
    from jsonb_array_elements(p -> 'orders') x
    on conflict (id) do update set status = excluded.status, bill_id = excluded.bill_id;

  insert into private.bookings (id, status, data)
    select x ->> 'id', x ->> 'status', x from jsonb_array_elements(coalesce(p -> 'bookings', '[]')) x
    on conflict (id) do update set status = excluded.status, data = excluded.data;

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

revoke execute on function private.is_open, private.bill_json, private.money, public.hotel_load from public;
revoke execute on function public.hotel_load from anon, authenticated;
grant execute on function public.hotel_load to service_role;
