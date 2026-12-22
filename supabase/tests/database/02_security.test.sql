-- Grants and RLS: anon, signed-in non-staff, kitchen, admin, cross-restaurant.
begin;
-- The CLI test runner logs in as a temporary role; act as postgres like a migration would.
set local role postgres;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(47);

-- Fixture (as postgres) -------------------------------------------------------
insert into auth.users (id, email, aud, role) values
  ('5ec00000-0000-4000-8000-0000000000a1', 'admin1@test.local',   'authenticated', 'authenticated'),
  ('5ec00000-0000-4000-8000-0000000000b1', 'kitchen1@test.local', 'authenticated', 'authenticated'),
  ('5ec00000-0000-4000-8000-0000000000a2', 'admin2@test.local',   'authenticated', 'authenticated'),
  ('5ec00000-0000-4000-8000-0000000000ff', 'nobody@test.local',   'authenticated', 'authenticated');

insert into public.restaurants (id, name) values
  ('5ec00000-0000-4000-8000-000000000001', 'Restaurant One'),
  ('5ec00000-0000-4000-8000-000000000002', 'Restaurant Two');
insert into public.staff (restaurant_id, user_id, role) values
  ('5ec00000-0000-4000-8000-000000000001', '5ec00000-0000-4000-8000-0000000000a1', 'admin'),
  ('5ec00000-0000-4000-8000-000000000001', '5ec00000-0000-4000-8000-0000000000b1', 'kitchen'),
  ('5ec00000-0000-4000-8000-000000000002', '5ec00000-0000-4000-8000-0000000000a2', 'admin');
insert into public.tables (id, restaurant_id, label, qr_token) values
  ('5ec00000-0000-4000-8000-0000000001a1', '5ec00000-0000-4000-8000-000000000001', 'R1-T1', 'sec-token-r1-aaaaaaaaaaaaaaaaa'),
  ('5ec00000-0000-4000-8000-0000000002a1', '5ec00000-0000-4000-8000-000000000002', 'R2-T1', 'sec-token-r2-aaaaaaaaaaaaaaaaa');
insert into public.categories (id, restaurant_id, name) values
  ('5ec00000-0000-4000-8000-0000000001c1', '5ec00000-0000-4000-8000-000000000001', 'Mains'),
  ('5ec00000-0000-4000-8000-0000000002c1', '5ec00000-0000-4000-8000-000000000002', 'Mains');
insert into public.menu_items (id, restaurant_id, category_id, name, price_paise) values
  ('5ec00000-0000-4000-8000-000000001101', '5ec00000-0000-4000-8000-000000000001', '5ec00000-0000-4000-8000-0000000001c1', 'R1 dish', 10000),
  ('5ec00000-0000-4000-8000-000000002101', '5ec00000-0000-4000-8000-000000000002', '5ec00000-0000-4000-8000-0000000002c1', 'R2 dish', 10000);
create temp table o1 as select * from public.place_order('sec-token-r1-aaaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"5ec00000-0000-4000-8000-000000001101","quantity":1}]', null, gen_random_uuid());
create temp table o2 as select * from public.place_order('sec-token-r2-aaaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"5ec00000-0000-4000-8000-000000002101","quantity":1}]', null, gen_random_uuid());
grant select on o1, o2 to anon, authenticated;

-- Function privileges ----------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.place_order(text, jsonb, text, uuid)', 'execute'),
  'anon cannot execute place_order');
select ok(not has_function_privilege('authenticated', 'public.place_order(text, jsonb, text, uuid)', 'execute'),
  'authenticated cannot execute place_order');
select ok(has_function_privilege('service_role', 'public.place_order(text, jsonb, text, uuid)', 'execute'),
  'service_role can execute place_order');
select ok(not exists (
  select 1 from information_schema.routine_privileges
  where specific_schema = 'public' and routine_name = 'place_order' and grantee = 'PUBLIC'),
  'PUBLIC has no execute grant on place_order');

-- Anonymous client --------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok('select * from public.orders',       '42501', null, 'anon cannot read orders');
select throws_ok('select * from public.order_items',  '42501', null, 'anon cannot read order_items');
select throws_ok('select * from public.staff',        '42501', null, 'anon cannot read staff');
select throws_ok('select * from public.tables',       '42501', null, 'anon cannot read tables');
select throws_ok('select * from public.menu_items',   '42501', null, 'anon cannot read menu_items');
select throws_ok('select * from public.categories',   '42501', null, 'anon cannot read categories');
select throws_ok('select * from public.daily_stock',  '42501', null, 'anon cannot read daily_stock');
select throws_ok('select * from public.restaurants',  '42501', null, 'anon cannot read restaurants');
select throws_ok('select * from private.order_counters', '42501', null, 'anon cannot read private tables');
select throws_ok($$ select * from public.place_order('sec-token-r1-aaaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"5ec00000-0000-4000-8000-000000001101","quantity":1}]', null, gen_random_uuid()) $$,
  '42501', null, 'anon cannot call place_order');
select throws_ok($$ update public.orders set status = 'cancelled' $$, '42501', null, 'anon cannot change orders');
set local role postgres;

-- Signed in, but not staff ---------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"5ec00000-0000-4000-8000-0000000000ff","role":"authenticated"}', true);
select is((select count(*)::integer from public.orders), 0, 'non-staff user sees no orders');
select is((select count(*)::integer from public.tables), 0, 'non-staff user sees no tables');
select is((select count(*)::integer from public.staff), 0, 'non-staff user sees no staff');
select is((select count(*)::integer from public.restaurants), 0, 'non-staff user sees no restaurants');
select throws_ok($$ select * from public.place_order('sec-token-r1-aaaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"5ec00000-0000-4000-8000-000000001101","quantity":1}]', null, gen_random_uuid()) $$,
  '42501', null, 'a signed-in user cannot call place_order');
set local role postgres;

-- Kitchen staff of restaurant 1 --------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"5ec00000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
select is((select array_agg(id) from public.orders), array[(select order_id from o1)], 'kitchen sees only its own restaurant''s orders');
select is((select count(*)::integer from public.order_items), 1, 'kitchen sees its own order items only');
select is((select count(*)::integer from public.tables), 0, 'kitchen cannot read tables (or QR tokens)');
select is((select count(*)::integer from public.menu_items), 0, 'kitchen cannot read the menu tables');
select lives_ok($$ update public.orders set status = 'preparing' where id = (select order_id from o1) $$, 'kitchen can change status');
select is((select status::text from public.orders where id = (select order_id from o1)), 'preparing', 'status change took effect');
select throws_ok($$ update public.orders set total_paise = 1 where id = (select order_id from o1) $$,
  '42501', null, 'kitchen cannot change order totals');
update public.orders set status = 'preparing' where id = (select order_id from o2);
select throws_ok($$ insert into public.menu_items (restaurant_id, category_id, name, price_paise)
  values ('5ec00000-0000-4000-8000-000000000001', '5ec00000-0000-4000-8000-0000000001c1', 'Kitchen dish', 100) $$,
  '42501', null, 'kitchen cannot add menu items');
update public.restaurants set is_accepting_orders = false;
select throws_ok($$ select public.regenerate_qr_token('5ec00000-0000-4000-8000-0000000001a1') $$,
  'P0002', 'not_found', 'kitchen cannot regenerate QR tokens');
set local role postgres;
select is((select status::text from public.orders where id = (select order_id from o2)), 'new', 'kitchen cannot change another restaurant''s order');
select is((select is_accepting_orders from public.restaurants where id = '5ec00000-0000-4000-8000-000000000001'), true,
  'kitchen cannot pause ordering');

-- Admin of restaurant 1 -----------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"5ec00000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
select is((select count(*)::integer from public.tables), 1, 'admin sees only its own tables');
select is((select count(*)::integer from public.staff), 2, 'admin sees only its own team');
select lives_ok($$ insert into public.menu_items (restaurant_id, category_id, name, price_paise)
  values ('5ec00000-0000-4000-8000-000000000001', '5ec00000-0000-4000-8000-0000000001c1', 'New dish', 12000) $$,
  'admin can add a menu item');
select throws_ok($$ insert into public.menu_items (restaurant_id, category_id, name, price_paise)
  values ('5ec00000-0000-4000-8000-000000000002', '5ec00000-0000-4000-8000-0000000002c1', 'Sneaky dish', 100) $$,
  '42501', null, 'admin cannot add items to another restaurant');
select is((select count(*)::integer from public.menu_items where restaurant_id = '5ec00000-0000-4000-8000-000000000002'), 0,
  'admin cannot read another restaurant''s menu');
update public.tables set qr_token = 'chosen-by-admin-aaaaaaaaaaaaaa';
select is((select count(*)::integer from public.tables where qr_token = 'chosen-by-admin-aaaaaaaaaaaaaa'), 0,
  'admins cannot choose a qr_token: any write is replaced by a random token');
select ok((select char_length(qr_token) = 32 from public.tables where id = '5ec00000-0000-4000-8000-0000000001a1'),
  'the replaced token is a fresh 32-character random token');
select throws_ok($$ insert into public.orders (restaurant_id, table_id, table_label_snapshot, order_number, business_date,
    subtotal_paise, gst_rate_bps, gst_paise, total_paise, idempotency_key)
  values ('5ec00000-0000-4000-8000-000000000001', '5ec00000-0000-4000-8000-0000000001a1', 'x', 99, current_date, 0, 0, 0, 0, gen_random_uuid()) $$,
  '42501', null, 'admins cannot insert orders directly');
select throws_ok($$ select public.regenerate_qr_token('5ec00000-0000-4000-8000-0000000002a1') $$,
  'P0002', 'not_found', 'admin cannot regenerate another restaurant''s QR');
select isnt((select public.regenerate_qr_token('5ec00000-0000-4000-8000-0000000001a1')), 'sec-token-r1-aaaaaaaaaaaaaaaaa',
  'admin can regenerate its own table''s QR token');
select lives_ok($$ update public.restaurants set is_accepting_orders = false where id = '5ec00000-0000-4000-8000-000000000001' $$,
  'admin can pause ordering');
set local role postgres;

select is((select is_accepting_orders from public.restaurants where id = '5ec00000-0000-4000-8000-000000000001'), false,
  'pause took effect');
select is((select qr_token from public.tables where id = '5ec00000-0000-4000-8000-0000000002a1'), 'sec-token-r2-aaaaaaaaaaaaaaaaa',
  'admin 1''s blanket qr_token update did not touch restaurant 2''s table');
update public.restaurants set is_accepting_orders = true;
set local role service_role;
select throws_ok($$ select * from public.place_order('sec-token-r1-aaaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"5ec00000-0000-4000-8000-000000001101","quantity":1}]', null, gen_random_uuid()) $$,
  'P0001', 'invalid_table', 'the old QR token stops working after regeneration');
set local role postgres;

-- Admin of restaurant 2 cannot see restaurant 1 ------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"5ec00000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
select is((select array_agg(id) from public.orders), array[(select order_id from o2)], 'admin 2 sees only restaurant 2 orders');
select is((select count(*)::integer from public.restaurants), 1, 'admin 2 sees only restaurant 2');
set local role postgres;

select * from finish();
rollback;
