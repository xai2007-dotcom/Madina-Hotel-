-- Swiggy and Zomato orders, typed in by a waiter. They have no table and are closed when the rider takes them.
alter table private.orders add column online jsonb;
alter table private.bills drop constraint bills_method_check;
alter table private.bills add constraint bills_method_check check (method in ('Cash', 'UPI', 'Card', 'Swiggy', 'Zomato'));

create or replace function private.order_json(o private.orders) returns jsonb language sql stable set search_path = ''
as $$ select jsonb_strip_nulls(jsonb_build_object('id', o.id, 'no', o.no, 'table', o.table_no, 'online', o.online, 'lines', o.lines,
  'note', o.note, 'source', o.source, 'by', o.by_name, 'status', o.status, 'placedAt', private.ms(o.placed_at))) $$;

-- Guests never see online orders.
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
      where o.bill_id is null and (staff or (qr and p_table > 0 and o.table_no = p_table))),
    'calls', (select coalesce(jsonb_agg(private.call_json(c) order by c.at), '[]') from private.calls c
      where staff or (qr and c.table_no = p_table)),
    'demo', h.demo
  ) || case when owner then jsonb_build_object(
    'plan', h.plan, 'planRequest', h.plan_request, 'daily', h.daily, 'undoPrices', h.undo_prices, 'nextBill', h.next_bill,
    'staff', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'role', s.role, 'active', s.active, 'pin', '')
      order by s.name), '[]') from private.staff s)
  ) else '{}' end;
end $$;

-- Online orders count in the totals, not as a waiter's sales.
create or replace function public.hotel_report(p_days int default null) returns jsonb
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
    l as (select o.id, o.online, coalesce(o.by_name, case o.source when 'Customer' then 'Customer phone' else 'Waiter' end) as who,
        x ->> 'name' as dish, (x ->> 'qty')::int as qty, (x ->> 'qty')::int * (x ->> 'price')::int as amount
      from o, jsonb_array_elements(o.lines) x)
    select jsonb_build_object(
      'collected', (select coalesce(sum(amount), 0) from b),
      'bills', (select count(*) from b),
      'methods', (select coalesce(jsonb_object_agg(method, amount), '{}') from (select method, sum(amount) amount from b group by 1) m),
      'top', (select coalesce(jsonb_agg(jsonb_build_object('name', dish, 'qty', qty) order by qty desc, dish), '[]')
        from (select dish, sum(qty) qty from l group by 1 order by 2 desc, 1 limit 6) t),
      'waiters', (select coalesce(jsonb_agg(jsonb_build_object('name', who, 'orders', orders, 'amount', amount) order by amount desc), '[]')
        from (select who, count(distinct id) orders, sum(amount) amount from l where online is null group by 1) w),
      'week', (select jsonb_agg(jsonb_build_object('day', d, 'count', n, 'amount', amount) order by d) from (
        select d, count(p.id) n, coalesce(sum(p.amount), 0) amount
        from generate_series(today - 6, today) d
        left join private.bills p on p.paid_at >= to_timestamp((today - 6) * 86400.0 - 19800) and private.day(p.paid_at) = d
        group by d) w)));
end $$;

create or replace function public.hotel_commit(p_rev bigint, p jsonb) returns boolean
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
  insert into private.dishes (id, name, price, veg, category, sold_out, photo, half)
    select (x ->> 'id')::int, x ->> 'name', (x ->> 'price')::int, (x ->> 'veg')::boolean, x ->> 'category', (x ->> 'soldOut')::boolean, x ->> 'photo', (x ->> 'half')::int
    from jsonb_array_elements(p -> 'dishes') x
    on conflict (id) do update set name = excluded.name, price = excluded.price, veg = excluded.veg,
      category = excluded.category, sold_out = excluded.sold_out, photo = excluded.photo, half = excluded.half;

  insert into private.bills
    select x ->> 'id', (x ->> 'no')::int, (x ->> 'table')::int, (x ->> 'subtotal')::int, (x ->> 'discount')::int, (x ->> 'tax')::int,
      (x ->> 'amount')::int, x ->> 'method', private.at(x -> 'paidAt')
    from jsonb_array_elements(p -> 'bills') x;

  delete from private.orders where bill_id is null and id in (select jsonb_array_elements_text(p -> 'ordersGone'));
  insert into private.orders (id, no, table_no, lines, note, source, by_name, status, placed_at, bill_id, online)
    select x ->> 'id', (x ->> 'no')::int, (x ->> 'table')::int, x -> 'lines', x ->> 'note', x ->> 'source', x ->> 'by',
      (x ->> 'status')::int, private.at(x -> 'placedAt'), x ->> 'billId', x -> 'online'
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
