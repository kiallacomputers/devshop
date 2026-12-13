create or replace function public.catalogue_page_ids(p_categories bigint[], p_markup numeric, p_standard numeric, p_sort text, p_page integer) returns jsonb language sql stable security invoker set search_path='' as $$
with base as (
 select id,name,coalesce(pricing_level_markup_override_percent,0) as extra,buy_price_ex_gst as buy,
 case when trim(price) ~ '^[+-]?[0-9]+(\.[0-9]+)?$' then trim(price)::numeric else 0 end as stored
 from public.products where active=true and category_id=any(p_categories)
), priced as (
 select id,name,case when buy>0 then greatest(1,round(buy*(1+(p_markup+extra)/100)*1.1))
 when stored<=0 then 0 when p_markup=p_standard then round(stored,2)
 else greatest(1,round(stored/nullif(1+(p_standard+extra)/100,0)*(1+(p_markup+extra)/100))) end as customer_price from base
), page_rows as (
 select * from priced order by case when p_sort='price-asc' then customer_price end asc,case when p_sort='price-desc' then customer_price end desc,case when p_sort='name-asc' then lower(name) end asc,case when p_sort='name-desc' then lower(name) end desc,id limit 24 offset ((greatest(1,least(p_page,100000))-1)*24)
)
select jsonb_build_object('total',(select count(*) from priced),'ids',coalesce((select jsonb_agg(id) from page_rows),'[]'::jsonb));
$$;
revoke all on function public.catalogue_page_ids(bigint[],numeric,numeric,text,integer) from public,anon,authenticated;
grant execute on function public.catalogue_page_ids(bigint[],numeric,numeric,text,integer) to service_role;