-- Cold drinks and water. The app shows them once src/lib/menu.ts has the Cold Drinks section.
insert into private.dishes (id, name, price, veg, category)
select h.next_dish + d.n, d.name, d.price, true, 'Cold Drinks'
from private.hotel h, (values
  (0, 'Campa (150 ml)', 10),
  (1, 'Campa (500 ml)', 20),
  (2, 'Campa (1 litre)', 40),
  (3, 'Campa (2.25 litre)', 90),
  (4, 'Campa Energy (180 ml)', 30),
  (5, 'Lahori Zeera (160 ml)', 10),
  (6, 'Lahori Zeera (300 ml)', 20),
  (7, 'Appy Fizz (250 ml)', 20),
  (8, 'Mango Drink (250 ml)', 20),
  (9, 'Water Bottle (500 ml)', 10),
  (10, 'Water Bottle (1 litre)', 20)
) as d (n, name, price);

-- A price change made before this can no longer be undone, as after any other menu change.
update private.hotel set next_dish = next_dish + 11, menu_rev = menu_rev + 1, rev = rev + 1, undo_prices = null;
