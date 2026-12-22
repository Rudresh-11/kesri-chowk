-- Sales report for the admin pages: served orders only, between two business
-- dates (inclusive). SECURITY INVOKER, so RLS on orders/order_items applies,
-- and it refuses anyone who isn't an admin of that restaurant.
create function public.sales_report(p_restaurant_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if p_restaurant_id is null or p_from is null or p_to is null
     or p_to < p_from or p_to - p_from > 366 then
    raise exception 'bad_request' using detail = 'Give a date range of at most a year.';
  end if;

  if not exists (
    select 1
    from private.staff_restaurants(array['admin']::public.staff_role[]) as r(id)
    where r.id = p_restaurant_id
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with served as (
    select o.id, o.business_date, o.subtotal_paise, o.gst_paise, o.total_paise
    from public.orders o
    where o.restaurant_id = p_restaurant_id
      and o.business_date between p_from and p_to
      and o.status = 'served'
  ),
  items as (
    select oi.name_snapshot as name,
           sum(oi.quantity)::int as quantity,
           sum(oi.quantity * oi.price_paise_snapshot)::bigint as revenue_paise
    from public.order_items oi
    join served s on s.id = oi.order_id
    group by oi.name_snapshot
  ),
  days as (
    select business_date, count(*)::int as orders, sum(total_paise)::bigint as total_paise
    from served
    group by business_date
  )
  select jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'orders', (select count(*) from served),
    'subtotal_paise', (select coalesce(sum(subtotal_paise), 0) from served),
    'gst_paise', (select coalesce(sum(gst_paise), 0) from served),
    'total_paise', (select coalesce(sum(total_paise), 0) from served),
    'by_day', coalesce((
      select jsonb_agg(jsonb_build_object('date', business_date, 'orders', orders, 'total_paise', total_paise)
                       order by business_date)
      from days), '[]'::jsonb),
    'top_items', coalesce((
      select jsonb_agg(jsonb_build_object('name', name, 'quantity', quantity, 'revenue_paise', revenue_paise)
                       order by quantity desc, revenue_paise desc, name)
      from (select * from items order by quantity desc, revenue_paise desc, name limit 10) t), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.sales_report(uuid, date, date) from public, anon;
grant execute on function public.sales_report(uuid, date, date) to authenticated;
