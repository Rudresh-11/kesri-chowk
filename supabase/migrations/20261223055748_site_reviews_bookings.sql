-- Public site: guest reviews (one per served order, shown after an admin
-- approves), the most-served dishes, and table bookings.
-- Guests never touch these tables directly: Next.js server code calls the
-- functions below with the secret key (service_role only). Admins read and
-- moderate through RLS.

-- ---------------------------------------------------------------------------
-- Reviews
-- ---------------------------------------------------------------------------
create table public.reviews (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  order_id      uuid unique references public.orders (id) on delete set null,
  -- kept so the admin still sees which order it was if the order is deleted
  order_number  integer,
  table_label   text,
  rating        smallint not null check (rating between 1 and 5),
  comment       text check (char_length(comment) <= 500),
  guest_name    text check (char_length(guest_name) between 1 and 40),
  status        text not null default 'pending' check (status in ('pending', 'published', 'hidden')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index reviews_restaurant_status_idx on public.reviews (restaurant_id, status, created_at desc);
create trigger reviews_touch
  before update on public.reviews
  for each row execute function private.touch_updated_at();

-- A guest reviews their own order (identified by its secret public token)
-- once it has been served. One review per order.
create function public.submit_review(
  p_order_token text,
  p_rating      integer,
  p_comment     text default null,
  p_name        text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order public.orders;
  v_id    uuid;
begin
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'bad_request' using errcode = 'P0001';
  end if;

  select * into v_order from public.orders o where o.public_token = p_order_token;
  if not found then
    raise exception 'invalid_order' using errcode = 'P0001';
  end if;
  if v_order.status <> 'served' then
    raise exception 'not_served' using errcode = 'P0001';
  end if;

  insert into public.reviews (restaurant_id, order_id, order_number, table_label, rating, comment, guest_name)
  values (v_order.restaurant_id, v_order.id, v_order.order_number, v_order.table_label_snapshot, p_rating,
          nullif(btrim(p_comment), ''), nullif(btrim(p_name), ''))
  on conflict (order_id) do nothing
  returning id into v_id;

  if v_id is null then
    raise exception 'already_reviewed' using errcode = 'P0001';
  end if;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Most-served dishes (served orders only, dishes still on the menu)
-- ---------------------------------------------------------------------------
create function public.most_served(p_restaurant_id uuid, p_days integer default 30, p_limit integer default 3)
returns table (menu_item_id uuid, name text, image_path text, quantity bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select oi.menu_item_id, mi.name, mi.image_path, sum(oi.quantity)::bigint as quantity
  from public.orders o
  join public.order_items oi on oi.order_id = o.id
  join public.menu_items mi on mi.id = oi.menu_item_id
  where o.restaurant_id = p_restaurant_id
    and o.status = 'served'
    and o.business_date > private.business_date(p_restaurant_id) - greatest(p_days, 1)
    and mi.is_available
  group by oi.menu_item_id, mi.name, mi.image_path
  order by quantity desc, mi.name
  limit least(greatest(p_limit, 1), 10);
$$;

-- ---------------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------------
alter table public.restaurants
  add column booking_seats_per_slot integer not null default 40
  check (booking_seats_per_slot between 0 and 500);

create table public.bookings (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  ref           text not null unique,
  booking_date  date not null,
  slot          time not null check (extract(minute from slot) in (0, 30) and extract(second from slot) = 0),
  guests        integer not null check (guests between 1 and 12),
  seating       text not null check (seating in ('courtyard', 'window', 'hall', 'family')),
  name          text not null check (char_length(btrim(name)) between 2 and 60),
  phone         text not null check (phone ~ '^[6-9][0-9]{9}$'),
  email         text check (email is null or (char_length(email) <= 120 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  note          text check (char_length(note) <= 300),
  status        text not null default 'requested' check (status in ('requested', 'confirmed', 'cancelled')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index bookings_restaurant_date_idx on public.bookings (restaurant_id, booking_date, slot);
create index bookings_restaurant_phone_idx on public.bookings (restaurant_id, phone, booking_date);
create trigger bookings_touch
  before update on public.bookings
  for each row execute function private.touch_updated_at();

-- Bookable times: lunch 12:00-15:00 and dinner 19:00-22:00, every 30 minutes.
create function private.booking_slots()
returns setof time
language sql
immutable
set search_path = ''
as $$
  select t::time from generate_series(timestamp '2000-01-01 12:00', timestamp '2000-01-01 15:00', interval '30 minutes') t
  union all
  select t::time from generate_series(timestamp '2000-01-01 19:00', timestamp '2000-01-01 22:00', interval '30 minutes') t;
$$;

-- Seats left per bookable time on a day (times already past today are left out).
create function public.booking_availability(p_restaurant_id uuid, p_date date)
returns table (slot time, seats_left integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.slot,
         greatest(r.booking_seats_per_slot - coalesce((
           select sum(b.guests)::integer
           from public.bookings b
           where b.restaurant_id = r.id and b.booking_date = p_date and b.slot = s.slot and b.status <> 'cancelled'
         ), 0), 0) as seats_left
  from public.restaurants r
  cross join private.booking_slots() as s(slot)
  where r.id = p_restaurant_id
    and p_date between private.business_date(r.id) and private.business_date(r.id) + 13
    and (p_date > private.business_date(r.id) or s.slot > (now() at time zone r.timezone)::time)
  order by s.slot;
$$;

-- A guest books a table. Within the next 14 days, at a bookable time that
-- hasn't passed; the party must fit in the seats left at that time; one phone
-- number can hold at most 3 upcoming bookings.
create function public.create_booking(
  p_restaurant_id uuid,
  p_date          date,
  p_slot          time,
  p_guests        integer,
  p_seating       text,
  p_name          text,
  p_phone         text,
  p_email         text default null,
  p_note          text default null
)
returns table (booking_id uuid, booking_ref text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_rest  public.restaurants;
  v_today date;
  v_used  integer;
  v_ref   text;
  v_id    uuid;
begin
  select * into v_rest from public.restaurants r where r.id = p_restaurant_id;
  if not found then
    raise exception 'bad_request' using errcode = 'P0001', detail = 'restaurant';
  end if;
  v_today := private.business_date(p_restaurant_id);
  if p_date is null or p_date < v_today or p_date > v_today + 13 then
    raise exception 'bad_request' using errcode = 'P0001', detail = 'date';
  end if;
  if p_slot is null or p_slot not in (select private.booking_slots())
     or (p_date = v_today and p_slot <= (now() at time zone v_rest.timezone)::time) then
    raise exception 'bad_request' using errcode = 'P0001', detail = 'time';
  end if;
  if p_guests is null or p_guests not between 1 and 12 then
    raise exception 'bad_request' using errcode = 'P0001', detail = 'guests';
  end if;

  -- One booking at a time per restaurant/day/time, so two guests can't both
  -- take the last seats.
  perform pg_advisory_xact_lock(hashtextextended(p_restaurant_id::text || '|' || p_date::text || '|' || p_slot::text, 0));

  if (select count(*) from public.bookings b
      where b.restaurant_id = p_restaurant_id and b.phone = p_phone
        and b.status <> 'cancelled' and b.booking_date >= v_today) >= 3 then
    raise exception 'too_many_bookings' using errcode = 'P0001';
  end if;

  select coalesce(sum(b.guests), 0)::integer into v_used
  from public.bookings b
  where b.restaurant_id = p_restaurant_id and b.booking_date = p_date and b.slot = p_slot and b.status <> 'cancelled';
  if v_used + p_guests > v_rest.booking_seats_per_slot then
    raise exception 'slot_full' using errcode = 'P0001', hint = greatest(v_rest.booking_seats_per_slot - v_used, 0)::text;
  end if;

  for i in 1..5 loop
    v_ref := 'TB-' || upper(substr(md5(gen_random_uuid()::text), 1, 6));
    begin
      insert into public.bookings (restaurant_id, ref, booking_date, slot, guests, seating, name, phone, email, note)
      values (p_restaurant_id, v_ref, p_date, p_slot, p_guests, p_seating, btrim(p_name), p_phone,
              nullif(btrim(p_email), ''), nullif(btrim(p_note), ''))
      returning id into v_id;
      exit;
    exception when unique_violation then
      if i = 5 then raise; end if;
    end;
  end loop;

  return query select v_id, v_ref;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges (explicit, as in the first migration)
-- ---------------------------------------------------------------------------
revoke all on table public.reviews, public.bookings from public, anon, authenticated;
grant select, insert, update, delete on table public.reviews, public.bookings to service_role;
grant select on table public.reviews, public.bookings to authenticated;
grant update (status) on table public.reviews, public.bookings to authenticated;
grant update (booking_seats_per_slot) on table public.restaurants to authenticated;

revoke all on function public.submit_review(text, integer, text, text) from public, anon, authenticated;
revoke all on function public.most_served(uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.booking_availability(uuid, date) from public, anon, authenticated;
revoke all on function public.create_booking(uuid, date, time, integer, text, text, text, text, text) from public, anon, authenticated;
revoke all on function private.booking_slots() from public, anon, authenticated;
grant execute on function public.submit_review(text, integer, text, text) to service_role;
grant execute on function public.most_served(uuid, integer, integer) to service_role;
grant execute on function public.booking_availability(uuid, date) to service_role;
grant execute on function public.create_booking(uuid, date, time, integer, text, text, text, text, text) to service_role;
grant execute on function private.booking_slots() to service_role;

-- ---------------------------------------------------------------------------
-- Row level security: admins of the restaurant read and moderate
-- ---------------------------------------------------------------------------
alter table public.reviews  enable row level security;
alter table public.bookings enable row level security;

create policy "admins read reviews" on public.reviews
  for select to authenticated
  using (restaurant_id in (select private.staff_restaurants(array['admin']::public.staff_role[])));
create policy "admins moderate reviews" on public.reviews
  for update to authenticated
  using (restaurant_id in (select private.staff_restaurants(array['admin']::public.staff_role[])))
  with check (restaurant_id in (select private.staff_restaurants(array['admin']::public.staff_role[])));

create policy "admins read bookings" on public.bookings
  for select to authenticated
  using (restaurant_id in (select private.staff_restaurants(array['admin']::public.staff_role[])));
create policy "admins update bookings" on public.bookings
  for update to authenticated
  using (restaurant_id in (select private.staff_restaurants(array['admin']::public.staff_role[])))
  with check (restaurant_id in (select private.staff_restaurants(array['admin']::public.staff_role[])));
