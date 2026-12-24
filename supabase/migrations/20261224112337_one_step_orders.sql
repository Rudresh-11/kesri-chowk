-- One step in the kitchen: an order goes straight from "new" to "served"
-- (or "cancelled"). The 'preparing' and 'ready' values stay in the enum so
-- old orders and their history keep their status; an order still in one of
-- them can only be served or cancelled. Nothing can enter them any more.
create or replace function private.orders_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - 'status' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at') then
    raise exception 'order_immutable' using errcode = 'P0001', detail = 'Only status can change.';
  end if;

  if not (
    old.status in ('new', 'preparing', 'ready') and new.status in ('served', 'cancelled')
  ) then
    raise exception 'invalid_transition'
      using errcode = 'P0001', detail = format('%s -> %s', old.status, new.status);
  end if;

  new.updated_at := now();
  return new;
end;
$$;
