-- The hotel does not want photos on the menu.
update private.dishes set photo = null where photo is not null;
update private.hotel set rev = rev + 1, menu_rev = menu_rev + 1 where id = 1;
select private.ping((select rev from private.hotel where id = 1));
