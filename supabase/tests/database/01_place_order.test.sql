-- place_order, stock, status rules, numbering and business dates.
begin;
-- The CLI test runner logs in as a temporary role; act as postgres like a migration would.
set local role postgres;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(53);

-- Fixture (as postgres) -------------------------------------------------------
insert into public.restaurants (id, name) values ('7e570000-0000-4000-8000-000000000001', 'Test Restaurant');
insert into public.tables (id, restaurant_id, label, qr_token, is_active) values
  ('7e570000-0000-4000-8000-0000000000a1', '7e570000-0000-4000-8000-000000000001', 'A1', 'test-token-a1-aaaaaaaaaaaaaaaa', true),
  ('7e570000-0000-4000-8000-0000000000a2', '7e570000-0000-4000-8000-000000000001', 'A2', 'test-token-a2-aaaaaaaaaaaaaaaa', true),
  ('7e570000-0000-4000-8000-0000000000a3', '7e570000-0000-4000-8000-000000000001', 'A3', 'test-token-a3-aaaaaaaaaaaaaaaa', false),
  ('7e570000-0000-4000-8000-0000000000a4', '7e570000-0000-4000-8000-000000000001', 'A4', 'test-token-a4-aaaaaaaaaaaaaaaa', true),
  ('7e570000-0000-4000-8000-0000000000a5', '7e570000-0000-4000-8000-000000000001', 'A5', 'test-token-a5-aaaaaaaaaaaaaaaa', true);
insert into public.categories (id, restaurant_id, name)
values ('7e570000-0000-4000-8000-0000000000c1', '7e570000-0000-4000-8000-000000000001', 'Mains');
insert into public.menu_items (id, restaurant_id, category_id, name, price_paise, daily_portions, is_available) values
  ('7e570000-0000-4000-8000-000000000101', '7e570000-0000-4000-8000-000000000001', '7e570000-0000-4000-8000-0000000000c1', 'Thali',           18000, null, true),
  ('7e570000-0000-4000-8000-000000000102', '7e570000-0000-4000-8000-000000000001', '7e570000-0000-4000-8000-0000000000c1', 'Misal',           18000, null, true),
  ('7e570000-0000-4000-8000-000000000103', '7e570000-0000-4000-8000-000000000001', '7e570000-0000-4000-8000-0000000000c1', 'Puran poli',      14000, null, true),
  ('7e570000-0000-4000-8000-000000000104', '7e570000-0000-4000-8000-000000000001', '7e570000-0000-4000-8000-0000000000c1', 'Limited biryani', 10000, 3,    true),
  ('7e570000-0000-4000-8000-000000000105', '7e570000-0000-4000-8000-000000000001', '7e570000-0000-4000-8000-0000000000c1', 'Off menu',         9000, null, false);

-- Orders are placed the way the server places them: as service_role.
set local role service_role;

-- GST and totals: 2 x Rs 180 + Rs 180 + Rs 140 at 5% --------------------------
create temp table o_gst as
select * from public.place_order('test-token-a1-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":2},
    {"menu_item_id":"7e570000-0000-4000-8000-000000000102","quantity":1},
    {"menu_item_id":"7e570000-0000-4000-8000-000000000103","quantity":1}]',
  null, '00000000-0000-4000-8000-000000000001');

select is((select subtotal_paise from o_gst), 68000, 'subtotal: 2 x Rs 180 + Rs 180 + Rs 140 = Rs 680');
select is((select gst_paise from o_gst), 3400, 'GST at 5% = Rs 34');
select is((select total_paise from o_gst), 71400, 'total = Rs 714');
select is((select was_created from o_gst), true, 'first call creates the order');
select is((select order_number from o_gst), 1, 'first order of the day is number 1');
select is((select business_date from o_gst), (now() at time zone 'Asia/Kolkata')::date, 'business_date is the IST date');
select is((select status::text from o_gst), 'new', 'new orders start as new');
select results_eq(
  $$ select name_snapshot, price_paise_snapshot, quantity from public.order_items
     where order_id = (select order_id from o_gst) order by name_snapshot $$,
  $$ values ('Misal'::text, 18000, 1), ('Puran poli'::text, 14000, 1), ('Thali'::text, 18000, 2) $$,
  'name and price snapshots are saved');
select is((select table_label_snapshot from public.orders where id = (select order_id from o_gst)), 'A1', 'table label is snapshotted');

-- Tampered browser price -----------------------------------------------------
create temp table o_tamper as
select * from public.place_order('test-token-a1-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"7e570000-0000-4000-8000-000000000103","quantity":1,"price_paise":1,"price":1,"price_paise_snapshot":1}]',
  null, '00000000-0000-4000-8000-000000000002');
select is((select subtotal_paise from o_tamper), 14000, 'a price sent by the browser is ignored');
select is((select price_paise_snapshot from public.order_items where order_id = (select order_id from o_tamper)), 14000,
  'the snapshot uses the database price');

-- Idempotency ----------------------------------------------------------------
create temp table o_replay as
select * from public.place_order('test-token-a1-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":5}]',
  null, '00000000-0000-4000-8000-000000000001');
select is((select order_id from o_replay), (select order_id from o_gst), 'same idempotency key returns the original order');
select is((select was_created from o_replay), false, 'replay reports was_created = false');
select is((select total_paise from o_replay), 71400, 'replay ignores the new items');
select is((select count(*)::integer from public.orders where idempotency_key = '00000000-0000-4000-8000-000000000001'), 1,
  'one order per idempotency key');
select throws_ok(
  $$ select * from public.place_order('test-token-a4-aaaaaaaaaaaaaaaa',
       '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":1}]', null, '00000000-0000-4000-8000-000000000001') $$,
  'P0001', 'idempotency_conflict', 'a key used by another table is rejected');

-- Tokens and pause -----------------------------------------------------------
select throws_ok(
  $$ select * from public.place_order('no-such-token-aaaaaaaaaaaaaaaa',
       '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":1}]', null, gen_random_uuid()) $$,
  'P0001', 'invalid_table', 'an unknown token cannot order');
select throws_ok(
  $$ select * from public.place_order('test-token-a3-aaaaaaaaaaaaaaaa',
       '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":1}]', null, gen_random_uuid()) $$,
  'P0001', 'invalid_table', 'a disabled table cannot order');
update public.restaurants set is_accepting_orders = false where id = '7e570000-0000-4000-8000-000000000001';
select throws_ok(
  $$ select * from public.place_order('test-token-a1-aaaaaaaaaaaaaaaa',
       '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":1}]', null, gen_random_uuid()) $$,
  'P0001', 'not_accepting', 'a paused restaurant cannot take orders');
update public.restaurants set is_accepting_orders = true where id = '7e570000-0000-4000-8000-000000000001';

-- Input validation ------------------------------------------------------------
select throws_ok($$ select * from public.place_order('test-token-a1-aaaaaaaaaaaaaaaa', '[]', null, gen_random_uuid()) $$,
  'P0001', 'bad_items', 'an empty order is rejected');
select throws_ok($$ select * from public.place_order('test-token-a1-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":21}]', null, gen_random_uuid()) $$,
  'P0001', 'bad_items', 'quantity above 20 is rejected');
select throws_ok($$ select * from public.place_order('test-token-a1-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":0}]', null, gen_random_uuid()) $$,
  'P0001', 'bad_items', 'quantity 0 is rejected');
select throws_ok($$ select * from public.place_order('test-token-a1-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":1.5}]', null, gen_random_uuid()) $$,
  'P0001', 'bad_items', 'fractional quantity is rejected');
select throws_ok($$ select * from public.place_order('test-token-a1-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":"2"}]', null, gen_random_uuid()) $$,
  'P0001', 'bad_items', 'string quantity is rejected');
select throws_ok($$ select * from public.place_order('test-token-a1-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":1},
    {"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":1}]', null, gen_random_uuid()) $$,
  'P0001', 'bad_items', 'duplicate lines are rejected');
select throws_ok($$ select * from public.place_order('test-token-a1-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"not-a-uuid","quantity":1}]', null, gen_random_uuid()) $$,
  'P0001', 'bad_items', 'a malformed item id is rejected');
select throws_ok($$ select * from public.place_order('test-token-a1-aaaaaaaaaaaaaaaa',
  (select jsonb_agg(jsonb_build_object('menu_item_id', gen_random_uuid(), 'quantity', 1)) from generate_series(1, 31)),
  null, gen_random_uuid()) $$,
  'P0001', 'bad_items', 'more than 30 lines is rejected');
select throws_ok($$ select * from public.place_order('test-token-a1-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"7e570000-0000-4000-8000-000000000105","quantity":1}]', null, gen_random_uuid()) $$,
  'P0001', 'unavailable', 'an unavailable item cannot be ordered');
select throws_ok($$ select * from public.place_order('test-token-a1-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"11111111-1111-4111-8111-111111111111","quantity":1}]', null, gen_random_uuid()) $$,
  'P0001', 'unavailable', 'an unknown item cannot be ordered');
select throws_ok($$ select * from public.place_order('test-token-a1-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":1}]', repeat('x', 301), gen_random_uuid()) $$,
  'P0001', 'bad_request', 'a note over 300 characters is rejected');

-- Portions: daily refill, decrement, sold out ----------------------------------
select is((select count(*)::integer from public.daily_stock where menu_item_id = '7e570000-0000-4000-8000-000000000104'), 0,
  'no stock row exists before the first order of the day');
create temp table o_stock as
select * from public.place_order('test-token-a1-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"7e570000-0000-4000-8000-000000000104","quantity":2}]', null, '00000000-0000-4000-8000-000000000003');
select is((select portions_left from public.daily_stock
           where menu_item_id = '7e570000-0000-4000-8000-000000000104' and business_date = (select business_date from o_stock)), 1,
  'first order of the day creates stock from daily_portions (3) and takes 2');
select is((select count(*)::integer from public.daily_stock where menu_item_id = '7e570000-0000-4000-8000-000000000101'), 0,
  'unlimited items get no stock row');
select throws_ok($$ select * from public.place_order('test-token-a4-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"7e570000-0000-4000-8000-000000000104","quantity":2}]', null, gen_random_uuid()) $$,
  'P0001', 'sold_out', 'cannot order more portions than are left');
select is((select portions_left from public.daily_stock where menu_item_id = '7e570000-0000-4000-8000-000000000104'), 1,
  'a failed order leaves stock unchanged');

-- Cancel restores portions exactly once -----------------------------------------
update public.orders set status = 'cancelled' where id = (select order_id from o_stock);
select is((select portions_left from public.daily_stock where menu_item_id = '7e570000-0000-4000-8000-000000000104'), 3,
  'cancelling restores the portions');
select throws_ok($$ update public.orders set status = 'cancelled' where id = (select order_id from o_stock) $$,
  'P0001', 'invalid_transition', 'an order cannot be cancelled twice');
select is((select portions_left from public.daily_stock where menu_item_id = '7e570000-0000-4000-8000-000000000104'), 3,
  'the second cancel restores nothing');

-- Status transitions ---------------------------------------------------------------
create temp table o_flow as
select * from public.place_order('test-token-a4-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":1}]', null, '00000000-0000-4000-8000-000000000004');
select is((select order_number from o_flow), 4, 'order numbers count up per restaurant per day');
select throws_ok($$ update public.orders set status = 'preparing' where id = (select order_id from o_flow) $$,
  'P0001', 'invalid_transition', 'new -> preparing is no longer used');
select throws_ok($$ update public.orders set status = 'ready' where id = (select order_id from o_flow) $$,
  'P0001', 'invalid_transition', 'new -> ready is no longer used');
select lives_ok($$ update public.orders set status = 'served' where id = (select order_id from o_flow) $$, 'new -> served in one step');
select throws_ok($$ update public.orders set status = 'new' where id = (select order_id from o_flow) $$,
  'P0001', 'invalid_transition', 'served -> new is not allowed');
select throws_ok($$ update public.orders set status = 'cancelled' where id = (select order_id from o_flow) $$,
  'P0001', 'invalid_transition', 'served -> cancelled is not allowed');
select throws_ok($$ update public.orders set status = 'served' where id = (select order_id from o_flow) $$,
  'P0001', 'invalid_transition', 'served is final');
select throws_ok($$ update public.orders set note = 'changed' where id = (select order_id from o_flow) $$,
  'P0001', 'order_immutable', 'columns other than status cannot change');

-- Rate limit per table: 5 orders per 10 minutes ------------------------------------
select lives_ok($$ select * from public.place_order('test-token-a2-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":1}]', null, '00000000-0000-4000-8000-0000000000b1') $$, 'table A2 order 1');
do $$
begin
  for i in 2..5 loop
    perform public.place_order('test-token-a2-aaaaaaaaaaaaaaaa',
      '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":1}]', null, gen_random_uuid());
  end loop;
end $$;
select throws_ok($$ select * from public.place_order('test-token-a2-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":1}]', null, gen_random_uuid()) $$,
  'P0001', 'rate_limited', 'the 6th order from one table within 10 minutes is refused');
select is((select was_created from public.place_order('test-token-a2-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":1}]', null, '00000000-0000-4000-8000-0000000000b1')), false,
  'a retry of an existing order still succeeds when rate limited');
select lives_ok($$ select * from public.place_order('test-token-a5-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":1}]', null, gen_random_uuid()) $$,
  'other tables are not affected by the limit');

-- Business date around midnight IST (UTC+05:30) -------------------------------------
select is(private.business_date('7e570000-0000-4000-8000-000000000001', '2026-12-22 18:29:59+00'), '2026-12-22'::date,
  '23:59:59 IST on the 22nd belongs to the 22nd');
select is(private.business_date('7e570000-0000-4000-8000-000000000001', '2026-12-22 18:30:00+00'), '2026-12-23'::date,
  '00:00:00 IST on the 23rd belongs to the 23rd (UTC is still the 22nd)');

-- Order numbers restart each business day -------------------------------------------
set local role postgres;
alter table public.orders disable trigger orders_guard_update;
update public.orders set business_date = business_date - 1 where restaurant_id = '7e570000-0000-4000-8000-000000000001';
alter table public.orders enable trigger orders_guard_update;
update private.order_counters set business_date = business_date - 1 where restaurant_id = '7e570000-0000-4000-8000-000000000001';
set local role service_role;
select is((select order_number from public.place_order('test-token-a5-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"7e570000-0000-4000-8000-000000000101","quantity":1}]', null, gen_random_uuid())), 1,
  'the first order of a new business day is number 1 again');

select * from finish();
rollback;
