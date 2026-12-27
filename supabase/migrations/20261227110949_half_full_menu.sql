-- Half and full plates, and the hotel's printed card in place of the first menu. Orders and bills keep the names and
-- prices they were placed with.
alter table private.dishes add column half int check (half between 1 and price - 1);

create or replace function private.dish_json(d private.dishes) returns jsonb language sql stable set search_path = ''
as $$ select jsonb_strip_nulls(jsonb_build_object('id', d.id, 'name', d.name, 'price', d.price, 'half', d.half, 'veg', d.veg,
  'category', d.category, 'soldOut', d.sold_out, 'photo', d.photo)) $$;

/** Saves one change in one transaction, only if nobody else saved since p_rev. Returns false otherwise. */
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

delete from private.dishes where true;

-- New ids, so a cart still open on a phone cannot turn into another dish.
insert into private.dishes (id, name, price, half, veg, category)
select h.next_dish + d.n, d.name, d.price, d.half, d.veg, d.category
from private.hotel h, (values
  (0, 'Chicken Masala Fry', 200, 120, false, 'Chicken Gravy (Bone)'),
  (1, 'Chicken Angaare', 230, 130, false, 'Chicken Gravy (Bone)'),
  (2, 'Chicken Daal Gosht', 200, 120, false, 'Chicken Gravy (Bone)'),
  (3, 'Chicken Kadhai', 300, 200, false, 'Chicken Gravy (Bone)'),
  (4, 'Chicken Handi', 300, 200, false, 'Chicken Gravy (Bone)'),
  (5, 'Chicken Mughlai', 300, 200, false, 'Chicken Gravy (Bone)'),
  (6, 'Chicken Rasheeda', 300, 200, false, 'Chicken Gravy (Bone)'),
  (7, 'Chicken Kolhapuri', 350, 250, false, 'Chicken Gravy (Bone)'),
  (8, 'Chicken Afghani', 350, 250, false, 'Chicken Gravy (Bone)'),
  (9, 'Chicken Nawabi', 350, 250, false, 'Chicken Gravy (Bone)'),
  (10, 'Chicken Korma', 250, 150, false, 'Chicken Gravy (Bone)'),
  (11, 'Chicken Dabba Gosht', 300, 200, false, 'Chicken Gravy (Bone)'),
  (12, 'Chicken Tawa Masala', 300, 200, false, 'Chicken Gravy (Bone)'),
  (13, 'Chicken 2 Pyaza', 230, 130, false, 'Chicken Gravy (Bone)'),
  (14, 'Chicken Raajma Masala', 270, 170, false, 'Chicken Gravy (Bone)'),
  (15, 'Chicken Masoor Masala', 270, 170, false, 'Chicken Gravy (Bone)'),
  (16, 'Chicken Palak', 280, 180, false, 'Chicken Gravy (Bone)'),
  (17, 'Chicken Keema Fry', 200, 120, false, 'Chicken Gravy (Boneless)'),
  (18, 'Chicken Keema Ghotala', 230, 130, false, 'Chicken Gravy (Boneless)'),
  (19, 'Butter Chicken', 300, 200, false, 'Chicken Gravy (Boneless)'),
  (20, 'Chicken Tikka Masala', 300, 200, false, 'Chicken Gravy (Boneless)'),
  (21, 'Chicken Lazeez', 350, 200, false, 'Chicken Gravy (Boneless)'),
  (22, 'Chicken Mumtaz', 350, 200, false, 'Chicken Gravy (Boneless)'),
  (23, 'Chicken Bhuna', 300, 200, false, 'Chicken Gravy (Boneless)'),
  (24, 'Chicken Lahori', 300, 200, false, 'Chicken Gravy (Boneless)'),
  (25, 'Chicken Hyderabadi', 300, 200, false, 'Chicken Gravy (Boneless)'),
  (26, 'Chicken Chatpata', 350, 200, false, 'Chicken Gravy (Boneless)'),
  (27, 'Chicken Baalti', 300, 200, false, 'Chicken Gravy (Boneless)'),
  (28, 'Chicken Madina Special', 550, null, false, 'Chicken Gravy'),
  (29, 'Chicken Patiyala', 450, null, false, 'Chicken Gravy'),
  (30, 'Chicken Tiranga', 450, null, false, 'Chicken Gravy'),
  (31, 'Chicken Lapeta', 400, null, false, 'Chicken Gravy'),
  (32, 'Chicken Metro', 450, null, false, 'Chicken Gravy'),
  (33, 'Chicken Panjabi', 550, null, false, 'Chicken Gravy'),
  (34, 'Chicken Yaadgaar', 550, null, false, 'Chicken Gravy'),
  (35, 'Chicken Tufaani', 500, null, false, 'Chicken Gravy'),
  (36, 'Chicken Chingari', 500, null, false, 'Chicken Gravy'),
  (37, 'Chicken Arbian', 600, null, false, 'Chicken Gravy'),
  (38, 'Chicken Lucknowi', 600, null, false, 'Chicken Gravy'),
  (39, 'Chicken Albela', 450, null, false, 'Chicken Gravy'),
  (40, 'Chicken Banjara', 500, null, false, 'Chicken Gravy'),
  (41, 'Chicken Hariyaali', 500, null, false, 'Chicken Gravy'),
  (42, 'Chicken Murgh Musalam', 700, 400, false, 'Chicken Gravy'),
  (43, 'Mutton Masala', 300, 200, false, 'Mutton Gravy'),
  (44, 'Mutton Angaare', 330, 230, false, 'Mutton Gravy'),
  (45, 'Mutton Daal Gosht', 300, 200, false, 'Mutton Gravy'),
  (46, 'Mutton Moghlai', 350, 250, false, 'Mutton Gravy'),
  (47, 'Mutton Rasheeda', 350, 250, false, 'Mutton Gravy'),
  (48, 'Mutton Kolhapuri', 400, 300, false, 'Mutton Gravy'),
  (49, 'Mutton Kadhai', 350, 250, false, 'Mutton Gravy'),
  (50, 'Mutton Handi', 350, 250, false, 'Mutton Gravy'),
  (51, 'Mutton 2 Pyaza', 300, 200, false, 'Mutton Gravy'),
  (52, 'Mutton Dabba Gosht', 350, 250, false, 'Mutton Gravy'),
  (53, 'Mutton Roghan Jush', 350, 250, false, 'Mutton Gravy'),
  (54, 'Mutton Afghani', 400, 300, false, 'Mutton Gravy'),
  (55, 'Mutton Korma', 300, 200, false, 'Mutton Gravy'),
  (56, 'Mutton Palak', 300, 200, false, 'Mutton Gravy'),
  (57, 'Mutton Rangeela', 550, null, false, 'Mutton Gravy'),
  (58, 'Mutton Madina Special', 700, null, false, 'Mutton Gravy'),
  (59, 'Mutton Tawa Masala', 350, 250, false, 'Mutton Gravy'),
  (60, 'Mutton Sukkha', 600, null, false, 'Mutton Gravy'),
  (61, 'Mutton Lucknowi', 700, null, false, 'Mutton Gravy'),
  (62, 'Anda Masala Fry', 160, 90, false, 'Egg'),
  (63, 'Anda Tod Fod', 180, 100, false, 'Egg'),
  (64, 'Anda Bhurji', 60, 40, false, 'Egg'),
  (65, 'Anda Omlette', 40, 30, false, 'Egg'),
  (66, 'Leg Tandoori', 120, null, false, 'Tandoori / Tikka / Kabab'),
  (67, 'Half Chicken Tandoori', 200, null, false, 'Tandoori / Tikka / Kabab'),
  (68, 'Full Chicken Tandoori', 350, null, false, 'Tandoori / Tikka / Kabab'),
  (69, 'Chicken Tikka', 120, null, false, 'Tandoori / Tikka / Kabab'),
  (70, 'Chicken Pahadi Tikka', 120, null, false, 'Tandoori / Tikka / Kabab'),
  (71, 'Chicken Malai Tikka', 120, null, false, 'Tandoori / Tikka / Kabab'),
  (72, 'Chicken Seekh Kabab', 70, null, false, 'Tandoori / Tikka / Kabab'),
  (73, 'Chicken Cheese Kabab', 40, null, false, 'Tandoori / Tikka / Kabab'),
  (74, 'Chicken Schezwan Kabab', 40, null, false, 'Tandoori / Tikka / Kabab'),
  (75, 'Chicken Myonis Kabab', 40, null, false, 'Tandoori / Tikka / Kabab'),
  (76, 'Chicken Hara Bhara Kabab', 40, null, false, 'Tandoori / Tikka / Kabab'),
  (77, 'Chicken Cutlet', 40, null, false, 'Tandoori / Tikka / Kabab'),
  (78, 'Chicken Cutlet Pav', 45, null, false, 'Tandoori / Tikka / Kabab'),
  (79, 'Chicken Roll', 50, null, false, 'Tandoori / Tikka / Kabab'),
  (80, 'Chicken Kaandi', 60, null, false, 'Tandoori / Tikka / Kabab'),
  (81, 'Chicken Baida Roti', 70, null, false, 'Tandoori / Tikka / Kabab'),
  (82, 'Chicken Lakhnawi Kabab', 15, null, false, 'Tandoori / Tikka / Kabab'),
  (83, 'Chicken Lakhnawi Kabab Pav', 20, null, false, 'Tandoori / Tikka / Kabab'),
  (84, 'Chicken Russian Kabab', 30, null, false, 'Tandoori / Tikka / Kabab'),
  (85, 'Chicken Russian Kabab Pav', 35, null, false, 'Tandoori / Tikka / Kabab'),
  (86, 'Chicken Tandoori Biryani', 140, 80, false, 'Biryani / Pulao'),
  (87, 'Chicken Tikka Biryani', 180, 120, false, 'Biryani / Pulao'),
  (88, 'Chicken Bhuna Biryani', 180, 120, false, 'Biryani / Pulao'),
  (89, 'Chicken Moradabadi Pulao', 140, 80, false, 'Biryani / Pulao'),
  (90, 'Chicken Tawa Pulao', 160, 100, false, 'Biryani / Pulao'),
  (91, 'Mutton Biryani', 300, 180, false, 'Biryani / Pulao'),
  (92, 'Mutton Tawa Pulao', 300, 180, false, 'Biryani / Pulao'),
  (93, 'Anda Biryani', 140, 80, false, 'Biryani / Pulao'),
  (94, 'Veg Biryani', 140, 80, true, 'Veg Biryani'),
  (95, 'Veg Tawa Pulao', 140, 80, true, 'Veg Biryani'),
  (96, 'Paneer Biryani', 150, 100, true, 'Veg Biryani'),
  (97, 'Paneer Tawa Pulao', 150, 100, true, 'Veg Biryani'),
  (98, 'Saada Rice', 60, 40, true, 'Rice'),
  (99, 'Jeera Rice', 100, 60, true, 'Rice'),
  (100, 'Basmati Rice', 100, 60, true, 'Rice'),
  (101, 'Daal Rice', 100, 60, true, 'Rice'),
  (102, 'Saada Daal', 100, 60, true, 'Daal'),
  (103, 'Daal Fry', 160, 90, true, 'Daal'),
  (104, 'Daal Fry Tadka', 200, 120, true, 'Daal'),
  (105, 'Daal Ghotala', 180, 100, true, 'Daal'),
  (106, 'Daal Khichdi', 200, 120, true, 'Daal'),
  (107, 'Daal Khichdi Tadka', 240, 140, true, 'Daal'),
  (108, 'Sabji', 100, 60, true, 'Vegetable'),
  (109, 'Sabji Fry', 120, 70, true, 'Vegetable'),
  (110, 'Mix Veg', 200, 120, true, 'Vegetable'),
  (111, 'Chana Masala', 200, 120, true, 'Vegetable'),
  (112, 'Mutter Paneer', 200, 120, true, 'Vegetable'),
  (113, 'Veg Kolhapuri', 230, 130, true, 'Vegetable'),
  (114, 'Veg Keema Kasturi', 250, 150, true, 'Vegetable'),
  (115, 'Veg Handi', 250, 150, true, 'Vegetable'),
  (116, 'Veg Tawa Masala', 250, 150, true, 'Vegetable'),
  (117, 'Aalu Mutter', 150, 100, true, 'Vegetable'),
  (118, 'Aalu Palak', 150, 100, true, 'Vegetable'),
  (119, 'Paneer Bhurji', 230, 130, true, 'Paneer'),
  (120, 'Paneer Masala', 230, 130, true, 'Paneer'),
  (121, 'Paneer Handi', 300, 200, true, 'Paneer'),
  (122, 'Paneer Kolhapuri', 300, 200, true, 'Paneer'),
  (123, 'Paneer Kadhai', 300, 200, true, 'Paneer'),
  (124, 'Paneer Tikka Masala', 300, 200, true, 'Paneer'),
  (125, 'Paneer Butter Masala', 300, 200, true, 'Paneer'),
  (126, 'Shahi Paneer', 300, 200, true, 'Paneer'),
  (127, 'Tufaani Paneer', 350, 250, true, 'Paneer'),
  (128, 'Palak Paneer', 250, 150, true, 'Paneer'),
  (129, 'Chapati', 10, null, true, 'Roti / Paratha'),
  (130, 'Butter Chapati', 15, null, true, 'Roti / Paratha'),
  (131, 'Tandoori Roti', 15, null, true, 'Roti / Paratha'),
  (132, 'Butter Tandoori Roti', 20, null, true, 'Roti / Paratha'),
  (133, 'Butter Tandoori Paratha', 30, null, true, 'Roti / Paratha'),
  (134, 'Tandoori Naan', 35, null, true, 'Roti / Paratha'),
  (135, 'Butter Tandoori Naan', 40, null, true, 'Roti / Paratha'),
  (136, 'Laccha Paratha', 25, null, true, 'Roti / Paratha'),
  (137, 'Butter Laccha Paratha', 30, null, true, 'Roti / Paratha'),
  (138, 'Mutton Dum Biryani (1 kg)', 1800, null, false, 'Catering: Mutton Rice'),
  (139, 'Mutton Malai Biryani (1 kg)', 1800, null, false, 'Catering: Mutton Rice'),
  (140, 'Mutton Cocktail Biryani (1 kg)', 1800, null, false, 'Catering: Mutton Rice'),
  (141, 'Mutton Cocktail Pulav (1 kg)', 1600, null, false, 'Catering: Mutton Rice'),
  (142, 'Mutton Dal Gosht Rice Kolam (1 kg)', 1700, null, false, 'Catering: Mutton Rice'),
  (143, 'Mutton Akhni Pulav Kolam (1 kg)', 1600, null, false, 'Catering: Mutton Rice'),
  (144, 'Mutton Akhni Pulav Basmati (1 kg)', 1700, null, false, 'Catering: Mutton Rice'),
  (145, 'Mutton Pulav With Sheekh (1 kg)', 1700, null, false, 'Catering: Mutton Rice'),
  (146, 'Chicken Dum Biryani (1 kg)', 1050, null, false, 'Catering: Chicken Rice'),
  (147, 'Chicken Tandoori Biryani (1 kg)', 1100, null, false, 'Catering: Chicken Rice'),
  (148, 'Chicken Tandoori Pulav (1 kg)', 1000, null, false, 'Catering: Chicken Rice'),
  (149, 'Chicken Cocktail Pulav (1 kg)', 1000, null, false, 'Catering: Chicken Rice'),
  (150, 'Chicken Malai Biryani (1 kg)', 1100, null, false, 'Catering: Chicken Rice'),
  (151, 'Chicken Zamzam Pulav With Sheekh (1 kg)', 1100, null, false, 'Catering: Chicken Rice'),
  (152, 'Chicken Tikka Biryani Boneless (1 kg)', 1250, null, false, 'Catering: Chicken Rice'),
  (153, 'Chicken Malai Tikka Biryani Boneless (1 kg)', 1300, null, false, 'Catering: Chicken Rice'),
  (154, 'Chicken Malai Sheekh Biryani Boneless (1 kg)', 1300, null, false, 'Catering: Chicken Rice'),
  (155, 'Chicken Akhni Pulav (1 kg)', 900, null, false, 'Catering: Chicken Rice'),
  (156, 'Chicken Moradabadi Biryani (1 kg)', 900, null, false, 'Catering: Chicken Rice'),
  (157, 'Chicken Hyderabadi Biryani (1 kg)', 1300, null, false, 'Catering: Chicken Rice'),
  (158, 'Veg Paneer Biryani (1 kg)', 900, null, true, 'Catering: Veg Rice'),
  (159, 'Paneer Tikka Biryani (1 kg)', 1000, null, true, 'Catering: Veg Rice'),
  (160, 'Veg Biryani (1 kg)', 800, null, true, 'Catering: Veg Rice'),
  (161, 'Paneer Biryani (1 kg)', 1000, null, true, 'Catering: Veg Rice'),
  (162, 'Veg Pulav (1 kg)', 700, null, true, 'Catering: Veg Rice'),
  (163, 'Jeera Rice (1 kg)', 300, null, true, 'Catering: Veg Rice'),
  (164, 'Green Peas Pulav (1 kg)', 400, null, true, 'Catering: Veg Rice'),
  (165, 'Veg Masala Pulav (1 kg)', 600, null, true, 'Catering: Veg Rice'),
  (166, 'Mutton Kaju (1 kg)', 1300, null, false, 'Catering: Mutton Gravy'),
  (167, 'Mutton Kurma (1 kg)', 1300, null, false, 'Catering: Mutton Gravy'),
  (168, 'Mutton Moghlai (1 kg)', 1300, null, false, 'Catering: Mutton Gravy'),
  (169, 'Mutton Green Masala (1 kg)', 1300, null, false, 'Catering: Mutton Gravy'),
  (170, 'Mutton Keema Dry (1 kg)', 1300, null, false, 'Catering: Mutton Gravy'),
  (171, 'Mutton Roast Gravy (1 kg)', 1400, null, false, 'Catering: Mutton Gravy'),
  (172, 'Mutton Dal Gosht (1 kg)', 1600, null, false, 'Catering: Mutton Gravy'),
  (173, 'Mutton Nahari (1 kg)', 1500, null, false, 'Catering: Mutton Gravy'),
  (174, 'Mutton Khichda (1 kg)', 1800, null, false, 'Catering: Mutton Gravy'),
  (175, 'Chicken Moghlai (1 kg)', 900, null, false, 'Catering: Chicken Gravy'),
  (176, 'Chicken Kurma (1 kg)', 850, null, false, 'Catering: Chicken Gravy'),
  (177, 'Chicken Kadhai (1 kg)', 900, null, false, 'Catering: Chicken Gravy'),
  (178, 'Chicken Angara (1 kg)', 850, null, false, 'Catering: Chicken Gravy'),
  (179, 'Chicken Kolhapuri (1 kg)', 900, null, false, 'Catering: Chicken Gravy'),
  (180, 'Chicken Green Masala (1 kg)', 900, null, false, 'Catering: Chicken Gravy'),
  (181, 'Chicken Tikka Masala Boneless (1 kg)', 1000, null, false, 'Catering: Chicken Gravy'),
  (182, 'Butter Chicken Boneless (1 kg)', 1000, null, false, 'Catering: Chicken Gravy'),
  (183, 'Chicken Tandoori Masala (1 kg)', 900, null, false, 'Catering: Chicken Gravy'),
  (184, 'Chicken Nahari Masala (1 kg)', 850, null, false, 'Catering: Chicken Gravy'),
  (185, 'Veg Kolhapuri (1 kg)', 850, null, true, 'Catering: Veg Gravy'),
  (186, 'Veg Kadhai (1 kg)', 700, null, true, 'Catering: Veg Gravy'),
  (187, 'Paneer Masala (1 kg)', 1000, null, true, 'Catering: Veg Gravy'),
  (188, 'Navratan Kurma (1 kg)', 800, null, true, 'Catering: Veg Gravy'),
  (189, 'Dal Fry Tadka (1 kg)', 700, null, true, 'Catering: Veg Gravy'),
  (190, 'Mutter Paneer (1 kg)', 800, null, true, 'Catering: Veg Gravy'),
  (191, 'Chana Masala (1 kg)', 700, null, true, 'Catering: Veg Gravy'),
  (192, 'Chicken Lollypop (1 kg)', 700, null, false, 'Catering: Starters'),
  (193, 'Chicken 65 Fry (1 kg)', 600, null, false, 'Catering: Starters'),
  (194, 'Chicken Drumstick (1 pc)', 80, null, false, 'Catering: Starters'),
  (195, 'Veg Hara Bhara Kabab (1 dozen)', 500, null, true, 'Catering: Veg Starter'),
  (196, 'Veg Cutlet (1 dozen)', 450, null, true, 'Catering: Veg Starter'),
  (197, 'Veg Kabab (1 dozen)', 400, null, true, 'Catering: Veg Starter'),
  (198, 'Veg Samosa (1 dozen)', 300, null, true, 'Catering: Veg Starter'),
  (199, 'Labsi / Rava Sooji (1 kg)', 700, null, true, 'Catering: Sweet Items'),
  (200, 'Dudhi / Pav Ka Halwa (1 kg)', 700, null, true, 'Catering: Sweet Items'),
  (201, 'Pineapple (1 kg)', 800, null, true, 'Catering: Sweet Items'),
  (202, 'Gajar Halwa (1 kg)', 800, null, true, 'Catering: Sweet Items'),
  (203, 'Gulab Jamun (1 pc)', 25, null, true, 'Catering: Sweet Items')
) d (n, name, price, half, veg, category);

update private.hotel set next_dish = next_dish + 204, menu_rev = menu_rev + 1, rev = rev + 1, undo_prices = null;
select private.ping(rev) from private.hotel;
