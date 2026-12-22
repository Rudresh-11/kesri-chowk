-- QR table ordering: schema, constraints, RLS, order functions, realtime and storage.
-- Money is integer paise. Guests never touch these tables directly: all guest
-- traffic goes through Next.js server code using the secret key (service_role).

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Private schema: helpers and internal tables. Not exposed to the Data API.
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

create type public.staff_role as enum ('admin', 'kitchen');
create type public.order_status as enum ('new', 'preparing', 'ready', 'served', 'cancelled');

-- 192-bit random, URL-safe token (32 chars).
create function private.new_token()
returns text
language sql
volatile
set search_path = ''
as $$
  select translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_');
$$;

create function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create function private.check_timezone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'invalid timezone: %', new.timezone using errcode = '22023';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.restaurants (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null check (char_length(name) between 1 and 120),
  timezone            text not null default 'Asia/Kolkata',
  gst_rate_bps        integer not null default 500 check (gst_rate_bps between 0 and 2800),
  is_accepting_orders boolean not null default true,
  created_at          timestamptz not null default now()
);
create trigger restaurants_check_timezone
  before insert or update of timezone on public.restaurants
  for each row execute function private.check_timezone();

create table public.staff (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  role          public.staff_role not null,
  created_at    timestamptz not null default now(),
  primary key (restaurant_id, user_id)
);
create index staff_user_id_idx on public.staff (user_id);

create table public.tables (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  label         text not null check (char_length(label) between 1 and 40),
  qr_token      text not null unique default private.new_token() check (char_length(qr_token) >= 22),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  unique (restaurant_id, label),
  unique (id, restaurant_id)
);

create table public.categories (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 60),
  sort_order    integer not null default 0,
  unique (restaurant_id, name),
  unique (id, restaurant_id)
);
create index categories_restaurant_sort_idx on public.categories (restaurant_id, sort_order);

create table public.menu_items (
  id             uuid primary key default gen_random_uuid(),
  restaurant_id  uuid not null references public.restaurants (id) on delete cascade,
  category_id    uuid not null,
  name           text not null check (char_length(name) between 1 and 80),
  description    text not null default '' check (char_length(description) <= 400),
  price_paise    integer not null check (price_paise between 1 and 1000000), -- up to Rs 10,000
  image_path     text check (char_length(image_path) <= 300),
  is_available   boolean not null default true,
  daily_portions integer check (daily_portions between 0 and 10000),        -- null = unlimited
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (category_id, restaurant_id)
    references public.categories (id, restaurant_id),
  unique (id, restaurant_id)
);
create index menu_items_category_id_idx on public.menu_items (category_id);
create index menu_items_restaurant_id_idx on public.menu_items (restaurant_id);
create trigger menu_items_touch
  before update on public.menu_items
  for each row execute function private.touch_updated_at();

-- A row exists only for items with limited portions on that business date.
create table public.daily_stock (
  restaurant_id uuid not null,
  menu_item_id  uuid not null,
  business_date date not null,
  portions_left integer not null check (portions_left >= 0),
  primary key (menu_item_id, business_date),
  foreign key (menu_item_id, restaurant_id)
    references public.menu_items (id, restaurant_id) on delete cascade
);
create index daily_stock_restaurant_date_idx on public.daily_stock (restaurant_id, business_date);

create table public.orders (
  id                   uuid primary key default gen_random_uuid(),
  restaurant_id        uuid not null references public.restaurants (id),
  table_id             uuid not null,
  table_label_snapshot text not null,
  order_number         integer not null check (order_number > 0),
  business_date        date not null,
  status               public.order_status not null default 'new',
  subtotal_paise       integer not null check (subtotal_paise >= 0),
  gst_rate_bps         integer not null check (gst_rate_bps between 0 and 2800),
  gst_paise            integer not null check (gst_paise >= 0),
  total_paise          integer not null,
  note                 text check (char_length(note) <= 300),
  public_token         text not null unique default private.new_token(),
  idempotency_key      uuid not null unique,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (total_paise = subtotal_paise + gst_paise),
  foreign key (table_id, restaurant_id)
    references public.tables (id, restaurant_id),
  unique (restaurant_id, business_date, order_number)
);
create index orders_open_idx on public.orders (restaurant_id, created_at)
  where status in ('new', 'preparing', 'ready');
create index orders_sales_idx on public.orders (restaurant_id, business_date)
  where status = 'served';
create index orders_table_created_idx on public.orders (table_id, created_at desc);

create table public.order_items (
  id                   bigint generated always as identity primary key,
  order_id             uuid not null references public.orders (id) on delete cascade,
  menu_item_id         uuid references public.menu_items (id) on delete set null,
  name_snapshot        text not null,
  price_paise_snapshot integer not null check (price_paise_snapshot > 0),
  quantity             integer not null check (quantity between 1 and 20),
  unique (order_id, menu_item_id)
);
create index order_items_menu_item_id_idx on public.order_items (menu_item_id);

-- Daily order numbers. The upsert row lock makes numbering gap-free and race-free.
create table private.order_counters (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  business_date date not null,
  last_number   integer not null default 0,
  primary key (restaurant_id, business_date)
);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create function private.business_date(p_restaurant_id uuid, p_at timestamptz default now())
returns date
language sql
stable
set search_path = ''
as $$
  select (p_at at time zone r.timezone)::date
  from public.restaurants r
  where r.id = p_restaurant_id;
$$;

-- Restaurants the signed-in user works at, optionally limited to some roles.
-- SECURITY DEFINER so RLS policies on staff can use it without recursion.
-- Lives in the unexposed private schema and only ever reads auth.uid()'s rows.
create function private.staff_restaurants(p_roles public.staff_role[] default null)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.restaurant_id
  from public.staff s
  where s.user_id = (select auth.uid())
    and (p_roles is null or s.role = any (p_roles));
$$;

-- ---------------------------------------------------------------------------
-- Order status rules
-- ---------------------------------------------------------------------------
create function private.orders_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - 'status' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at') then
    raise exception 'order_immutable' using errcode = 'P0001', detail = 'Only status can change.';
  end if;

  if not (
       (old.status = 'new'       and new.status in ('preparing', 'cancelled'))
    or (old.status = 'preparing' and new.status in ('ready', 'cancelled'))
    or (old.status = 'ready'     and new.status = 'served')
  ) then
    raise exception 'invalid_transition'
      using errcode = 'P0001', detail = format('%s -> %s', old.status, new.status);
  end if;

  new.updated_at := now();
  return new;
end;
$$;
create trigger orders_guard_update
  before update on public.orders
  for each row execute function private.orders_guard_update();

-- Puts cancelled portions back. Runs once per order because a second cancel
-- is rejected by orders_guard_update. SECURITY DEFINER because kitchen staff
-- may cancel but have no rights on daily_stock. Trigger functions cannot be
-- called directly.
create function private.orders_restore_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.daily_stock ds
     set portions_left = ds.portions_left + oi.qty
    from (
      select menu_item_id, sum(quantity)::integer as qty
      from public.order_items
      where order_id = new.id and menu_item_id is not null
      group by menu_item_id
    ) oi
   where ds.menu_item_id = oi.menu_item_id
     and ds.business_date = new.business_date;
  return null;
end;
$$;
create trigger orders_restore_stock
  after update of status on public.orders
  for each row
  when (new.status = 'cancelled' and old.status is distinct from 'cancelled')
  execute function private.orders_restore_stock();

-- ---------------------------------------------------------------------------
-- place_order: the only way to create an order. Server-side secret key only.
-- Errors are raised with message = a stable code:
--   bad_request, invalid_table, idempotency_conflict, not_accepting,
--   rate_limited, bad_items, unavailable (detail = item id),
--   sold_out (detail = item id, hint = portions left)
-- ---------------------------------------------------------------------------
create function public.place_order(
  p_table_token     text,
  p_items           jsonb,
  p_note            text,
  p_idempotency_key uuid
)
returns table (
  order_id       uuid,
  order_number   integer,
  public_token   text,
  status         public.order_status,
  business_date  date,
  subtotal_paise integer,
  gst_rate_bps   integer,
  gst_paise      integer,
  total_paise    integer,
  created_at     timestamptz,
  was_created    boolean
)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  c_max_lines   constant integer  := 30;
  c_max_qty     constant integer  := 20;
  c_rate_max    constant integer  := 5;
  c_rate_window constant interval := interval '10 minutes';

  v_table    public.tables%rowtype;
  v_rest     public.restaurants%rowtype;
  v_existing public.orders%rowtype;
  v_date     date;
  v_note     text;
  v_ids      uuid[];
  v_qtys     integer[];
  v_bad      uuid;
  v_left     integer;
  v_subtotal bigint;
  v_gst      bigint;
  v_number   integer;
  v_order    public.orders%rowtype;
begin
  if p_table_token is null or p_idempotency_key is null then
    raise exception 'bad_request' using errcode = 'P0001';
  end if;

  -- Lock the table row: serialises orders per table (exact rate limit and
  -- idempotency checks) without blocking other tables.
  select t.* into v_table
  from public.tables t
  where t.qr_token = p_table_token
  for update;
  if not found then
    raise exception 'invalid_table' using errcode = 'P0001';
  end if;

  -- Replay: same key returns the original order, before any other check.
  select o.* into v_existing from public.orders o where o.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.table_id <> v_table.id then
      raise exception 'idempotency_conflict' using errcode = 'P0001';
    end if;
    return query select v_existing.id, v_existing.order_number, v_existing.public_token,
      v_existing.status, v_existing.business_date, v_existing.subtotal_paise,
      v_existing.gst_rate_bps, v_existing.gst_paise, v_existing.total_paise,
      v_existing.created_at, false;
    return;
  end if;

  if not v_table.is_active then
    raise exception 'invalid_table' using errcode = 'P0001';
  end if;

  select r.* into v_rest from public.restaurants r where r.id = v_table.restaurant_id;
  if not v_rest.is_accepting_orders then
    raise exception 'not_accepting' using errcode = 'P0001';
  end if;

  if (select count(*) from public.orders o
      where o.table_id = v_table.id and o.created_at > now() - c_rate_window) >= c_rate_max then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  -- Items: [{ "menu_item_id": uuid, "quantity": int }]. Any other field
  -- (prices included) is ignored.
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > c_max_lines then
    raise exception 'bad_items' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) e
    where jsonb_typeof(e) <> 'object'
       or jsonb_typeof(e -> 'quantity') is distinct from 'number'
       or not (case when (e ->> 'quantity') ~ '^[0-9]{1,3}$'
                    then (e ->> 'quantity')::integer between 1 and c_max_qty
                    else false end)
       or coalesce(e ->> 'menu_item_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ) then
    raise exception 'bad_items' using errcode = 'P0001';
  end if;

  select array_agg((e ->> 'menu_item_id')::uuid order by (e ->> 'menu_item_id')::uuid),
         array_agg((e ->> 'quantity')::integer   order by (e ->> 'menu_item_id')::uuid)
    into v_ids, v_qtys
  from jsonb_array_elements(p_items) e;

  if (select count(distinct x) from unnest(v_ids) x) <> cardinality(v_ids) then
    raise exception 'bad_items' using errcode = 'P0001', detail = 'duplicate item';
  end if;

  select x into v_bad
  from unnest(v_ids) x
  where not exists (
    select 1 from public.menu_items m
    where m.id = x and m.restaurant_id = v_rest.id and m.is_available
  )
  limit 1;
  if v_bad is not null then
    raise exception 'unavailable' using errcode = 'P0001', detail = v_bad::text;
  end if;

  v_date := private.business_date(v_rest.id);

  -- Daily refill: first order of the day creates the stock row from daily_portions.
  insert into public.daily_stock (restaurant_id, menu_item_id, business_date, portions_left)
  select m.restaurant_id, m.id, v_date, m.daily_portions
  from public.menu_items m
  where m.id = any (v_ids) and m.daily_portions is not null
  on conflict (menu_item_id, business_date) do nothing;

  -- Lock stock rows in a fixed order so concurrent orders cannot deadlock.
  perform 1
  from public.daily_stock ds
  where ds.business_date = v_date and ds.menu_item_id = any (v_ids)
  order by ds.menu_item_id
  for update;

  select ds.menu_item_id, ds.portions_left into v_bad, v_left
  from public.daily_stock ds
  join unnest(v_ids, v_qtys) as want(id, qty) on want.id = ds.menu_item_id
  where ds.business_date = v_date and ds.portions_left < want.qty
  order by ds.menu_item_id
  limit 1;
  if v_bad is not null then
    raise exception 'sold_out' using errcode = 'P0001', detail = v_bad::text, hint = v_left::text;
  end if;

  update public.daily_stock ds
     set portions_left = ds.portions_left - want.qty
    from unnest(v_ids, v_qtys) as want(id, qty)
   where ds.menu_item_id = want.id and ds.business_date = v_date;

  -- Prices come from the database only.
  select sum(m.price_paise::bigint * want.qty) into v_subtotal
  from unnest(v_ids, v_qtys) as want(id, qty)
  join public.menu_items m on m.id = want.id;

  v_gst := (v_subtotal * v_rest.gst_rate_bps + 5000) / 10000;  -- round half up

  insert into private.order_counters as oc (restaurant_id, business_date, last_number)
  values (v_rest.id, v_date, 1)
  on conflict (restaurant_id, business_date)
    do update set last_number = oc.last_number + 1
  returning oc.last_number into v_number;

  v_note := nullif(btrim(p_note), '');
  if char_length(v_note) > 300 then
    raise exception 'bad_request' using errcode = 'P0001', detail = 'note too long';
  end if;

  insert into public.orders (
    restaurant_id, table_id, table_label_snapshot, order_number, business_date,
    subtotal_paise, gst_rate_bps, gst_paise, total_paise, note, idempotency_key
  ) values (
    v_rest.id, v_table.id, v_table.label, v_number, v_date,
    v_subtotal, v_rest.gst_rate_bps, v_gst, v_subtotal + v_gst, v_note, p_idempotency_key
  )
  returning * into v_order;

  insert into public.order_items (order_id, menu_item_id, name_snapshot, price_paise_snapshot, quantity)
  select v_order.id, m.id, m.name, m.price_paise, want.qty
  from unnest(v_ids, v_qtys) as want(id, qty)
  join public.menu_items m on m.id = want.id;

  return query select v_order.id, v_order.order_number, v_order.public_token, v_order.status,
    v_order.business_date, v_order.subtotal_paise, v_order.gst_rate_bps, v_order.gst_paise,
    v_order.total_paise, v_order.created_at, true;
end;
$$;

-- Admin-only: new QR token for a table; the old QR stops working immediately.
-- SECURITY DEFINER because qr_token is not writable by authenticated users;
-- the admin check is inside the function.
create function public.regenerate_qr_token(p_table_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
begin
  update public.tables t
     set qr_token = private.new_token()
   where t.id = p_table_id
     and t.restaurant_id in (select private.staff_restaurants(array['admin']::public.staff_role[]))
  returning t.qr_token into v_token;
  if v_token is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v_token;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges. New tables are not exposed to the Data API automatically, and
-- default privileges may differ per project, so everything is explicit.
-- ---------------------------------------------------------------------------
revoke all on table
  public.restaurants, public.staff, public.tables, public.categories,
  public.menu_items, public.daily_stock, public.orders, public.order_items
from public, anon, authenticated;
revoke all on table private.order_counters from public, anon, authenticated;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.place_order(text, jsonb, text, uuid) from public, anon, authenticated;
revoke all on function public.regenerate_qr_token(uuid) from public, anon, authenticated;

-- service_role: used only by Next.js server code (secret key).
grant select, insert, update, delete on table
  public.restaurants, public.staff, public.tables, public.categories,
  public.menu_items, public.daily_stock, public.orders, public.order_items
to service_role;
grant select, insert, update on table private.order_counters to service_role;
grant execute on function public.place_order(text, jsonb, text, uuid) to service_role;
grant execute on function private.business_date(uuid, timestamptz) to service_role, authenticated;
grant execute on function private.new_token() to service_role, authenticated;  -- column defaults

-- authenticated: staff, further limited by RLS below.
grant execute on function private.staff_restaurants(public.staff_role[]) to authenticated;
grant execute on function public.regenerate_qr_token(uuid) to authenticated;

grant select on table public.restaurants to authenticated;
grant update (name, timezone, gst_rate_bps, is_accepting_orders) on table public.restaurants to authenticated;
grant select on table public.staff to authenticated;
grant select, delete on table public.tables to authenticated;
grant insert (restaurant_id, label, is_active) on table public.tables to authenticated;
grant update (label, is_active) on table public.tables to authenticated;
grant select, insert, update, delete on table public.categories, public.menu_items, public.daily_stock to authenticated;
grant select on table public.orders, public.order_items to authenticated;
grant update (status) on table public.orders to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.restaurants enable row level security;
alter table public.staff       enable row level security;
alter table public.tables      enable row level security;
alter table public.categories  enable row level security;
alter table public.menu_items  enable row level security;
alter table public.daily_stock enable row level security;
alter table public.orders      enable row level security;
alter table public.order_items enable row level security;
alter table private.order_counters enable row level security;  -- no policies: service_role only

create policy "staff read own restaurant" on public.restaurants
  for select to authenticated
  using (id in (select private.staff_restaurants()));
create policy "admins update own restaurant" on public.restaurants
  for update to authenticated
  using (id in (select private.staff_restaurants(array['admin']::public.staff_role[])))
  with check (id in (select private.staff_restaurants(array['admin']::public.staff_role[])));

create policy "staff read self, admins read team" on public.staff
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or restaurant_id in (select private.staff_restaurants(array['admin']::public.staff_role[]))
  );

create policy "admins manage tables" on public.tables
  for all to authenticated
  using (restaurant_id in (select private.staff_restaurants(array['admin']::public.staff_role[])))
  with check (restaurant_id in (select private.staff_restaurants(array['admin']::public.staff_role[])));

create policy "admins manage categories" on public.categories
  for all to authenticated
  using (restaurant_id in (select private.staff_restaurants(array['admin']::public.staff_role[])))
  with check (restaurant_id in (select private.staff_restaurants(array['admin']::public.staff_role[])));

create policy "admins manage menu items" on public.menu_items
  for all to authenticated
  using (restaurant_id in (select private.staff_restaurants(array['admin']::public.staff_role[])))
  with check (restaurant_id in (select private.staff_restaurants(array['admin']::public.staff_role[])));

create policy "admins manage daily stock" on public.daily_stock
  for all to authenticated
  using (restaurant_id in (select private.staff_restaurants(array['admin']::public.staff_role[])))
  with check (restaurant_id in (select private.staff_restaurants(array['admin']::public.staff_role[])));

create policy "staff read orders" on public.orders
  for select to authenticated
  using (restaurant_id in (select private.staff_restaurants()));
create policy "staff update order status" on public.orders
  for update to authenticated
  using (restaurant_id in (select private.staff_restaurants()))
  with check (restaurant_id in (select private.staff_restaurants()));

create policy "staff read order items" on public.order_items
  for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = order_items.order_id
      and o.restaurant_id in (select private.staff_restaurants())
  ));

-- ---------------------------------------------------------------------------
-- Realtime: kitchen board listens to orders (RLS applies per subscriber).
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.orders;

-- ---------------------------------------------------------------------------
-- Storage: public-read bucket for menu photos, writable by that restaurant's
-- admins under the "<restaurant_id>/" prefix.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('menu-images', 'menu-images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "menu images: admins read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'menu-images'
    and (storage.foldername(name))[1] in (
      select r::text from private.staff_restaurants(array['admin']::public.staff_role[]) r)
  );
create policy "menu images: admins insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'menu-images'
    and (storage.foldername(name))[1] in (
      select r::text from private.staff_restaurants(array['admin']::public.staff_role[]) r)
  );
create policy "menu images: admins update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'menu-images'
    and (storage.foldername(name))[1] in (
      select r::text from private.staff_restaurants(array['admin']::public.staff_role[]) r)
  )
  with check (
    bucket_id = 'menu-images'
    and (storage.foldername(name))[1] in (
      select r::text from private.staff_restaurants(array['admin']::public.staff_role[]) r)
  );
create policy "menu images: admins delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'menu-images'
    and (storage.foldername(name))[1] in (
      select r::text from private.staff_restaurants(array['admin']::public.staff_role[]) r)
  );
