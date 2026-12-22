-- sales_report: served orders only, correct totals and top items, admins only.
begin;
set local role postgres;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(16);

insert into auth.users (id, email, aud, role) values
  ('5a1e0000-0000-4000-8000-0000000000a1', 'sales-admin@test.local',   'authenticated', 'authenticated'),
  ('5a1e0000-0000-4000-8000-0000000000b1', 'sales-kitchen@test.local', 'authenticated', 'authenticated'),
  ('5a1e0000-0000-4000-8000-0000000000a2', 'other-admin@test.local',   'authenticated', 'authenticated');
insert into public.restaurants (id, name) values
  ('5a1e0000-0000-4000-8000-000000000001', 'Sales One'),
  ('5a1e0000-0000-4000-8000-000000000002', 'Sales Two');
insert into public.staff (restaurant_id, user_id, role) values
  ('5a1e0000-0000-4000-8000-000000000001', '5a1e0000-0000-4000-8000-0000000000a1', 'admin'),
  ('5a1e0000-0000-4000-8000-000000000001', '5a1e0000-0000-4000-8000-0000000000b1', 'kitchen'),
  ('5a1e0000-0000-4000-8000-000000000002', '5a1e0000-0000-4000-8000-0000000000a2', 'admin');
insert into public.tables (restaurant_id, label, qr_token) values
  ('5a1e0000-0000-4000-8000-000000000001', 'S1', 'sales-token-1-aaaaaaaaaaaaaaaa'),
  ('5a1e0000-0000-4000-8000-000000000001', 'S2', 'sales-token-2-aaaaaaaaaaaaaaaa'),
  ('5a1e0000-0000-4000-8000-000000000001', 'S3', 'sales-token-3-aaaaaaaaaaaaaaaa'),
  ('5a1e0000-0000-4000-8000-000000000001', 'S4', 'sales-token-4-aaaaaaaaaaaaaaaa');
insert into public.categories (id, restaurant_id, name) values
  ('5a1e0000-0000-4000-8000-0000000000c1', '5a1e0000-0000-4000-8000-000000000001', 'Thalis');
insert into public.menu_items (id, restaurant_id, category_id, name, price_paise) values
  ('5a1e0000-0000-4000-8000-000000000101', '5a1e0000-0000-4000-8000-000000000001', '5a1e0000-0000-4000-8000-0000000000c1', 'Thali', 18000),
  ('5a1e0000-0000-4000-8000-000000000102', '5a1e0000-0000-4000-8000-000000000001', '5a1e0000-0000-4000-8000-0000000000c1', 'Mini', 14000);

-- served: 2 Thali + 1 Mini = 500 + 25 GST = 525
create temp table s1 as select * from public.place_order('sales-token-1-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"5a1e0000-0000-4000-8000-000000000101","quantity":2},{"menu_item_id":"5a1e0000-0000-4000-8000-000000000102","quantity":1}]', null, gen_random_uuid());
-- served: 1 Thali = 180 + 9 = 189
create temp table s2 as select * from public.place_order('sales-token-2-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"5a1e0000-0000-4000-8000-000000000101","quantity":1}]', null, gen_random_uuid());
-- cancelled: 3 Mini (would make Mini the top item if counted)
create temp table s3 as select * from public.place_order('sales-token-3-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"5a1e0000-0000-4000-8000-000000000102","quantity":3}]', null, gen_random_uuid());
-- still open: 1 Mini
create temp table s4 as select * from public.place_order('sales-token-4-aaaaaaaaaaaaaaaa',
  '[{"menu_item_id":"5a1e0000-0000-4000-8000-000000000102","quantity":1}]', null, gen_random_uuid());

update public.orders set status = 'preparing' where id in (select order_id from s1 union all select order_id from s2);
update public.orders set status = 'ready'     where id in (select order_id from s1 union all select order_id from s2);
update public.orders set status = 'served'    where id in (select order_id from s1 union all select order_id from s2);
update public.orders set status = 'cancelled' where id = (select order_id from s3);

create temp table today as select private.business_date('5a1e0000-0000-4000-8000-000000000001') as d;
grant select on today to authenticated, anon;

select ok(not has_function_privilege('anon', 'public.sales_report(uuid, date, date)', 'execute'), 'anon cannot run the sales report');
select is(
  (select p.prosecdef from pg_proc p where p.oid = 'public.sales_report(uuid, date, date)'::regprocedure),
  false, 'sales_report is SECURITY INVOKER');

-- Admin of restaurant 1 -------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"5a1e0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
create temp table r as
  select public.sales_report('5a1e0000-0000-4000-8000-000000000001', (select d from today), (select d from today)) as j;

select is((select (j->>'orders')::int from r), 2, 'counts served orders only');
select is((select (j->>'subtotal_paise')::int from r), 68000, 'subtotal Rs 680');
select is((select (j->>'gst_paise')::int from r), 3400, 'GST Rs 34');
select is((select (j->>'total_paise')::int from r), 71400, 'total Rs 714');
select is((select j->'top_items'->0->>'name' from r), 'Thali', 'top item is Thali (cancelled Minis not counted)');
select is((select (j->'top_items'->0->>'quantity')::int from r), 3, 'Thali: 3 sold');
select is((select (j->'top_items'->0->>'revenue_paise')::int from r), 54000, 'Thali: Rs 540 before GST');
select is((select (j->'top_items'->1->>'quantity')::int from r), 1, 'Mini: 1 sold (open and cancelled excluded)');
select is((select jsonb_array_length(j->'by_day') from r), 1, 'one day in the breakdown');
select is(
  (select (public.sales_report('5a1e0000-0000-4000-8000-000000000001', (select d from today) - 7, (select d from today) - 1)->>'orders')::int),
  0, 'a range before today has no sales');
select throws_ok(
  $$ select public.sales_report('5a1e0000-0000-4000-8000-000000000001', current_date, current_date - 1) $$,
  'P0001', 'bad_request', 'an inverted date range is refused');
select throws_ok(
  $$ select public.sales_report('5a1e0000-0000-4000-8000-000000000002', current_date - 1, current_date + 1) $$,
  '42501', 'forbidden', 'an admin cannot see another restaurant''s sales');

-- Kitchen of restaurant 1 -----------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"5a1e0000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
select throws_ok(
  $$ select public.sales_report('5a1e0000-0000-4000-8000-000000000001', current_date - 1, current_date + 1) $$,
  '42501', 'forbidden', 'kitchen staff cannot see sales');

-- Other restaurant's admin ----------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"5a1e0000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
select is(
  (select (public.sales_report('5a1e0000-0000-4000-8000-000000000002', (select d from today), (select d from today))->>'orders')::int),
  0, 'restaurant 2 sees only its own (no) sales');
set local role postgres;

select * from finish();
rollback;
