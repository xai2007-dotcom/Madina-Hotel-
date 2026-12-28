-- Swiggy and Zomato orders, typed in by a waiter. They have no table and are closed when the rider takes them.
-- The functions that read and write them come with the next migration.
alter table private.orders add column online jsonb;
alter table private.bills drop constraint bills_method_check;
alter table private.bills add constraint bills_method_check check (method in ('Cash', 'UPI', 'Card', 'Swiggy', 'Zomato'));
