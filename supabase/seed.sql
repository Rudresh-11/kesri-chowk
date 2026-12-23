-- Seed data for QR table ordering.
-- Starting data: one restaurant, 5 tables and 12 menu items.
-- Check names, prices and portions in /admin/menu before going live.
-- Safe to run more than once (fixed ids + on conflict do nothing).
-- QR tokens are generated randomly by the database; read them from /admin.

insert into public.restaurants (id, name, timezone, gst_rate_bps, is_accepting_orders)
values ('5eed0000-0000-4000-8000-000000000001', 'Kesari Chowk Pure Veg', 'Asia/Kolkata', 500, true)
on conflict (id) do nothing;

insert into public.tables (restaurant_id, label)
select '5eed0000-0000-4000-8000-000000000001', 'T' || n
from generate_series(1, 5) n
on conflict (restaurant_id, label) do nothing;

insert into public.categories (id, restaurant_id, name, sort_order) values
  ('5eed0000-0000-4000-8000-0000000000c1', '5eed0000-0000-4000-8000-000000000001', 'Thalis',            10),
  ('5eed0000-0000-4000-8000-0000000000c2', '5eed0000-0000-4000-8000-000000000001', 'Maharashtrian',     20),
  ('5eed0000-0000-4000-8000-0000000000c3', '5eed0000-0000-4000-8000-000000000001', 'Curries and rice',  30),
  ('5eed0000-0000-4000-8000-0000000000c4', '5eed0000-0000-4000-8000-000000000001', 'Drinks and sweets', 40)
on conflict (id) do nothing;

insert into public.menu_items (id, restaurant_id, category_id, name, description, price_paise, daily_portions) values
  ('5eed0000-0000-4000-8000-000000000101', '5eed0000-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-0000000000c1',
   'Kesari thali', 'Varan, bharli vangi, matki usal, koshimbir, puran poli, chapati, jeera rice, papad and solkadhi.', 28000, 40),
  ('5eed0000-0000-4000-8000-000000000102', '5eed0000-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-0000000000c1',
   'Mini thali', 'Two sabzis, dal, rice, three chapatis and a sweet.', 19000, null),
  ('5eed0000-0000-4000-8000-000000000103', '5eed0000-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-0000000000c2',
   'Kolhapuri misal pav', 'Sprouted matki in a fiery kat, farsan, onion, lemon and buttered pav.', 13000, 30),
  ('5eed0000-0000-4000-8000-000000000104', '5eed0000-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-0000000000c2',
   'Puran poli with ghee', 'Chana dal and jaggery flatbread with warm ghee and katachi amti.', 12000, 20),
  ('5eed0000-0000-4000-8000-000000000105', '5eed0000-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-0000000000c2',
   'Sabudana vada', 'Crisp sago and peanut fritters with sweet curd.', 9000, null),
  ('5eed0000-0000-4000-8000-000000000106', '5eed0000-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-0000000000c2',
   'Vada pav', 'Potato vada in a soft pav with dry garlic chutney.', 4000, null),
  ('5eed0000-0000-4000-8000-000000000107', '5eed0000-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-0000000000c3',
   'Paneer butter masala', 'Paneer in a tomato and cashew gravy, finished with butter.', 24000, null),
  ('5eed0000-0000-4000-8000-000000000108', '5eed0000-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-0000000000c3',
   'Bharli vangi', 'Baby brinjals stuffed with peanut, coconut and goda masala.', 19000, null),
  ('5eed0000-0000-4000-8000-000000000109', '5eed0000-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-0000000000c3',
   'Veg dum biryani', 'Basmati and vegetables sealed and slow-cooked, with raita.', 22000, 25),
  ('5eed0000-0000-4000-8000-000000000110', '5eed0000-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-0000000000c3',
   'Butter naan', 'From the tandoor, brushed with butter.', 4500, null),
  ('5eed0000-0000-4000-8000-000000000111', '5eed0000-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-0000000000c4',
   'Masala chaas', 'Spiced buttermilk with roasted cumin and coriander.', 5000, null),
  ('5eed0000-0000-4000-8000-000000000112', '5eed0000-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-0000000000c4',
   'Gulab jamun', 'Two warm jamuns in cardamom syrup.', 7000, 50)
on conflict (id) do nothing;
