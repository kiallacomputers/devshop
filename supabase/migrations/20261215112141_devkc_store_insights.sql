create or replace function public.store_sales_summary(p_days integer)
returns jsonb language sql stable security invoker set search_path = '' as $$
with bounds as (
 select now() - make_interval(hours => 24*p_days) as start_at,
        now() - make_interval(hours => 48*p_days) as prior_at
 where p_days in (1,7,30,90)
), sales as (
 select o.id, o.total, o.created_at >= b.start_at as current_period,
 coalesce(nullif(lower(trim(o.customer_email)),''),o.user_id::text) as buyer
 from public.orders o cross join bounds b
 where o.status in ('paid','processing','shipping','delivered')
 and o.created_at >= b.prior_at and o.created_at <= now()
), customers as (
 select buyer,count(*) as purchases from sales where current_period and buyer is not null group by buyer
), products as (
 select concat_ws(' · ', i.product_name, nullif(i.variant_name,'')) as name,sum(i.quantity) as units
 from sales s join public.order_items i on i.order_id=s.id where current_period
 group by i.product_id,i.variant_id,1 order by units desc,name limit 5
)
select jsonb_build_object(
 'revenue',coalesce(sum(total) filter(where current_period),0),
 'previous',coalesce(sum(total) filter(where not current_period),0),
 'orders',count(*) filter(where current_period),
 'customers',(select count(*) from customers),
 'repeat',(select count(*) from customers where purchases>1),
 'products',coalesce((select jsonb_agg(products order by units desc,name) from products),'[]'::jsonb)
) from sales
$$;
revoke all on function public.store_sales_summary(integer) from public,anon,authenticated;
grant execute on function public.store_sales_summary(integer) to service_role;
create index if not exists store_sales_created_at_idx on public.orders(created_at) where status in ('paid','processing','shipping','delivered');
