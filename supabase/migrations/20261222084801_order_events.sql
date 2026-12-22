-- Order activity for the admin Orders page: one row when an order is placed
-- and one for every status change after that, with who made it (guest,
-- kitchen or admin). Rows are written only by the trigger below.

create table public.order_events (
  id            bigint generated always as identity primary key,
  order_id      uuid not null references public.orders (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id),
  status        public.order_status not null,
  -- null = changed by a server process or by hand, not a signed-in person
  actor_role    text check (actor_role in ('guest', 'kitchen', 'admin')),
  created_at    timestamptz not null default now()
);
create index order_events_restaurant_created_idx on public.order_events (restaurant_id, created_at desc);
create index order_events_order_idx on public.order_events (order_id, created_at);

alter table public.order_events enable row level security;
revoke all on table public.order_events from anon, authenticated;
grant select on table public.order_events to authenticated;

create policy "staff read order events" on public.order_events
  for select to authenticated
  using (restaurant_id in (select private.staff_restaurants()));

-- SECURITY DEFINER so a kitchen user's status change can write the event,
-- although staff have no insert right on order_events. Kept in private
-- (not exposed) and callable only as a trigger.
create function private.log_order_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return null;
  end if;

  if tg_op = 'INSERT' then
    -- Orders are created only by place_order (service_role). The app's kitchen
    -- board sends x-order-source when staff add an order; otherwise a guest did.
    begin
      v_role := nullif(current_setting('request.headers', true), '')::json ->> 'x-order-source';
    exception when others then
      v_role := null;  -- never let a bad header block an order
    end;
    if v_role is null or v_role not in ('guest', 'kitchen', 'admin') then
      v_role := 'guest';
    end if;
  else
    select s.role::text into v_role
    from public.staff s
    where s.user_id = (select auth.uid())
      and s.restaurant_id = new.restaurant_id;
  end if;

  insert into public.order_events (order_id, restaurant_id, status, actor_role)
  values (new.id, new.restaurant_id, new.status, v_role);
  return null;
end;
$$;
revoke all on function private.log_order_event() from public, anon, authenticated;

create trigger orders_log_insert
  after insert on public.orders
  for each row execute function private.log_order_event();
create trigger orders_log_status
  after update of status on public.orders
  for each row execute function private.log_order_event();

-- Orders placed before this migration: "placed", plus their current status
-- at the time it was last changed (the steps in between weren't recorded).
insert into public.order_events (order_id, restaurant_id, status, actor_role, created_at)
select o.id, o.restaurant_id, 'new', 'guest', o.created_at
from public.orders o;
insert into public.order_events (order_id, restaurant_id, status, actor_role, created_at)
select o.id, o.restaurant_id, o.status, null, o.updated_at
from public.orders o
where o.status <> 'new';
