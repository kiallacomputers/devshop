alter table public.customer_pricing_levels add column if not exists discount_percent numeric not null default 0 check(discount_percent between 0 and 100), add column if not exists min_margin_percent numeric not null default 15 check(min_margin_percent >= 0 and min_margin_percent < 100), add column if not exists min_profit numeric not null default 5 check(min_profit >= 0), add column if not exists fee_percent numeric not null default 0 check(fee_percent >= 0 and fee_percent < 100), add column if not exists fee_fixed numeric not null default 0 check(fee_fixed >= 0);
alter table public.customer_pricing_levels add constraint kc_discount_margin_fee_check check(min_margin_percent + fee_percent*1.1 < 100);
drop trigger if exists customer_pricing_levels_sync_standard_products on public.customer_pricing_levels;
update public.customer_pricing_levels set discount_percent=case key when 'business_pricing' then 25 when 'family' then 30 when 'staff' then 30 else 0 end;
create table public.kc_discount_product_rules(product_id bigint primary key references public.products(id) on delete cascade,supplier_rrp_inc_gst numeric check(supplier_rrp_inc_gst>0),accounting_cost_ex_gst numeric check(accounting_cost_ex_gst>0),max_discount_percent numeric check(max_discount_percent between 0 and 100),excluded boolean not null default false);
create table public.kc_discount_category_rules(category_id bigint primary key references public.categories(id) on delete cascade,max_discount_percent numeric check(max_discount_percent between 0 and 100),excluded boolean not null default false);
alter table public.kc_discount_product_rules enable row level security;
alter table public.kc_discount_category_rules enable row level security;
revoke all on public.kc_discount_product_rules,public.kc_discount_category_rules from public,anon,authenticated;
grant select,insert,update,delete on public.kc_discount_product_rules,public.kc_discount_category_rules to service_role;
create or replace function public.kc_discount_calculate(stored numeric,rrp numeric,cost numeric,discount numeric,margin numeric,profit numeric,fee numeric,fixed_fee numeric,excluded boolean) returns jsonb language sql immutable set search_path='' as $$
with v as (select greatest(0,round(coalesce(stored,0),2)) as standard,
case when cost>0 and margin>=0 and fee>=0 and margin+fee*1.1<100 then ceil(100*greatest((cost+profit+fixed_fee)/(1/1.1-fee/100),(cost+fixed_fee)/((1-margin/100)/1.1-fee/100)))/100 end as floor),
p as (select *,case when excluded or discount<=0 or rrp is null or rrp<=0 or floor is null or floor>standard then standard else least(standard,greatest(floor,round(rrp*(1-discount/100),2))) end as price from v)
select jsonb_build_object('price',price,'standardPrice',standard,'minimumPrice',floor,'rrp',rrp,'cost',cost,'profit',case when cost>0 then round(price/1.1-cost-price*fee/100-fixed_fee,2) end,'reason',case when excluded then 'excluded' when floor>standard then 'below_floor' when rrp is null or rrp<=0 or floor is null then 'missing_data' when price<standard then 'discounted' else 'standard' end) from p
$$;
revoke all on function public.kc_discount_calculate(numeric,numeric,numeric,numeric,numeric,numeric,numeric,numeric,boolean) from public,anon,authenticated;
grant execute on function public.kc_discount_calculate(numeric,numeric,numeric,numeric,numeric,numeric,numeric,numeric,boolean) to service_role;
create or replace function public.kc_priced_products(p_key text,p_ids bigint[] default null,p_categories bigint[] default null) returns table(id bigint,name text,details jsonb) language sql stable set search_path='' as $$
with lvl as (select * from public.customer_pricing_levels where active and key=case when p_key='staff' then 'family' else p_key end), selected as (
select p.*,r.supplier_rrp_inc_gst, greatest(r.accounting_cost_ex_gst,p.buy_price_ex_gst,p.landed_cost_ex_gst) as verified_cost, r.excluded as product_excluded,r.max_discount_percent as product_cap,c.excluded as category_excluded,c.max_discount_percent as category_cap
from public.products p left join public.kc_discount_product_rules r on r.product_id=p.id left join public.kc_discount_category_rules c on c.category_id=p.category_id where (p_ids is null or p.id=any(p_ids)) and (p_categories is null or (p.active and p.category_id=any(p_categories))))
select p.id,p.name,public.kc_discount_calculate(case when trim(p.price) ~ '^[0-9]+(\.[0-9]+)?$' then trim(p.price)::numeric else 0 end,p.supplier_rrp_inc_gst,p.verified_cost,case when p_key='standard' then 0 else least(coalesce(l.discount_percent,0),coalesce(p.product_cap,100),coalesce(p.category_cap,100)) end,coalesce(l.min_margin_percent,15),coalesce(l.min_profit,5),coalesce(l.fee_percent,0),coalesce(l.fee_fixed,0),coalesce(p.product_excluded,false) or coalesce(p.category_excluded,false) or p.has_variants is true)
from selected p left join lvl l on true
$$;
revoke all on function public.kc_priced_products(text,bigint[],bigint[]) from public,anon,authenticated;
grant execute on function public.kc_priced_products(text,bigint[],bigint[]) to service_role;
create or replace function public.kc_discount_page_ids(p_categories bigint[],p_key text,p_sort text,p_page integer) returns jsonb language sql stable set search_path='' as $$
with priced as (select id,name,(details->>'price')::numeric customer_price from public.kc_priced_products(p_key,null,p_categories)), page_rows as (
select * from priced order by case when p_sort='price-asc' then customer_price end asc,case when p_sort='price-desc' then customer_price end desc,case when p_sort='name-asc' then lower(name) end asc,case when p_sort='name-desc' then lower(name) end desc,id limit 24 offset ((greatest(1,least(p_page,100000))-1)*24))
select jsonb_build_object('total',(select count(*) from priced),'ids',coalesce((select jsonb_agg(id) from page_rows),'[]'::jsonb))
$$;
revoke all on function public.kc_discount_page_ids(bigint[],text,text,integer) from public,anon,authenticated;
grant execute on function public.kc_discount_page_ids(bigint[],text,text,integer) to service_role;
create or replace function kc_catalogue.protect_accounting_price() returns trigger language plpgsql security definer set search_path='' as $$ begin
if new.price is distinct from old.price and coalesce(current_setting('kc_catalogue.accounting_pull',true),'')<>'1' and exists(select from kc_catalogue.links where product_id=old.id) then new.price:=old.price; end if; return new; end $$;
revoke all on function kc_catalogue.protect_accounting_price() from public,anon,authenticated;
create trigger kc_protect_accounting_price before update of price on public.products for each row execute function kc_catalogue.protect_accounting_price();

CREATE OR REPLACE FUNCTION kc_catalogue.apply_items(items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'kc_catalogue'
AS $function$
declare
 adopting boolean; matches integer;
 gallery jsonb; r jsonb; p public.products%rowtype; prior kc_catalogue.links%rowtype;
 sku text; code text; target bigint; cat bigint; parent bigint; label text; slug_base text;
 title text; body text; sale numeric; qty int; stock_next int; added int:=0; changed int:=0; skipped int:=0; conflicts int:=0;
begin
 perform set_config('kc_catalogue.accounting_pull','1',true);
 if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)=0 then raise exception 'Empty catalogue';end if;
 if exists(select from jsonb_array_elements(items) i group by upper(trim(i->>'sku')) having count(*)>1)
 or exists(select from jsonb_array_elements(items) i group by i->>'key' having count(*)>1) then raise exception 'Duplicate items';end if;
 for r in select value from jsonb_array_elements(items) order by value->>'key' loop
  sku:=trim(r->>'sku'); code:=r->>'key'; title:=trim(r->>'name'); body:=trim(r->>'blurb');
  if r->'hidden'='true'::jsonb then
   -- Only act on an established link. Never create a listing for a hide instruction.
   select * into prior from links where source_key=code for update;
   if found and not prior.hidden_by_accounting then
    update public.products set active=false where id=prior.product_id and active;
    if found then
     update links set hidden_by_accounting=true,last_sync=now() where source_key=code;
     changed:=changed+1;
    end if;
   end if;
   continue;
  end if;
  sale:=(r->>'price')::numeric; qty:=(r->>'stock')::integer;
  if nullif(sku,'') is null or nullif(code,'') is null or nullif(title,'') is null or sale is null or sale<=0 or sale>99999999 or qty<0 or qty>32767 then
   skipped:=skipped+1;continue;
  end if;
  select * into prior from links where source_key=code;
  gallery:=case when case when jsonb_typeof(r->'images')='array' then
     jsonb_array_length(r->'images') between 1 and 4 and not exists(
      select from jsonb_array_elements_text(r->'images') as u(url)
      where url is null or length(url)>2048 or url ~ '[[:space:]]' or url !~ '^https://partner[.]leadersystems[.]com[.]au/Images/[^[:space:]]{1,}'
     ) else false end then r->'images' end;
  if gallery is not null then gallery:=kc_catalogue.local_images(gallery);end if;
  target:=coalesce(prior.product_id,(r->>'shopId')::bigint);
  -- Match only an explicit publication. A hide request above never claims a listing.
  adopting:=false;
  if target is null then
   if code is distinct from 'sku:'||upper(sku) or exists(
    select from public.product_variants where upper(trim(product_code))=upper(sku)
   ) then skipped:=skipped+1;continue;end if;
   select count(*),min(id) into matches,target
   from public.products where upper(trim(product_code))=upper(sku);
   if matches>1 then skipped:=skipped+1;continue;end if;
   adopting:=matches=1;
  end if;
  if target is null then
   gallery:=coalesce(gallery,'[]'::jsonb);
   parent:=null;cat:=null;
   foreach label in array array[r->>'category',r->>'subcategory'] loop
    if nullif(trim(label),'') is null then continue; end if;
    select id into cat from public.categories where lower(trim(name))=lower(trim(label)) and parent_id is not distinct from parent and active order by id limit 1;
    if cat is null then
     slug_base:=trim(both '-' from regexp_replace(lower(label),'[^a-z0-9]+','-','g'));
     if slug_base='' or exists(select from public.categories where slug=slug_base) then cat:=null;exit;end if;
     insert into public.categories(name,slug,parent_id,active) values(label,slug_base,parent,true) returning id into cat;
    end if;
    parent:=cat;
   end loop;
   slug_base:=trim(both '-' from regexp_replace(lower(sku),'[^a-z0-9]+','-','g'));
   if cat is null or slug_base='' or exists(select from public.products where slug=slug_base) then skipped:=skipped+1;continue;end if;
   insert into public.products(name,product_code,slug,category_id,blurb,description,price,stock,brand,mpn,gtin,images,active,featured,refurbished,
    leader_stock_vic,leader_stock_nsw,leader_stock_qld,leader_stock_sa,leader_stock_wa)
   values(title,sku,slug_base,cat,coalesce(body,title),jsonb_build_array(jsonb_build_object('type','paragraph','text',coalesce(body,title)))::json,
    sale::text,coalesce(qty,0),r->>'brand',r->>'mpn',r->>'gtin',
    coalesce(gallery,'[]'::jsonb)::json,
    true,false,false,coalesce((r#>>'{warehouse,VIC}')::int,0),coalesce((r#>>'{warehouse,NSW}')::int,0),
    coalesce((r#>>'{warehouse,QLD}')::int,0),coalesce((r#>>'{warehouse,SA}')::int,0),coalesce((r#>>'{warehouse,WA}')::int,0))
    returning id into target;
   added:=added+1;
  else
   select * into p from public.products where id=target for update;
   if not found or (not p.active and not coalesce(prior.hidden_by_accounting,false)) or p.has_variants or upper(trim(p.product_code)) is distinct from upper(sku)
    or exists(select from public.product_variants where product_id=target)
    or exists(select from links where product_id=target and source_key<>code) then skipped:=skipped+1;continue;end if;
   if adopting then
    -- Retain the shop row, slug, order references, manual gallery and independent stock.
    prior.last_title:=coalesce(p.name,'');
    prior.last_blurb:=coalesce(p.blurb,'');
    if coalesce(p.images::jsonb,'[]'::jsonb)='[]'::jsonb then
     prior.last_supplier_images:=p.images::jsonb;
     if prior.last_supplier_images is null and gallery is not null then
      update public.products set images=gallery::json where id=target;
      p.images:=gallery::json;
      prior.last_supplier_images:=gallery;
     end if;
    end if;
   end if;
   if prior.hidden_by_accounting then
    update public.products set active=true where id=target and not active;
    update links set hidden_by_accounting=false where source_key=code;
   end if;
   -- Preserve any manually edited gallery, including a deliberate removal.
   if prior.last_supplier_images is null or p.images::jsonb is distinct from prior.last_supplier_images or gallery is null then
    gallery:=prior.last_supplier_images;
   elsif gallery is distinct from prior.last_supplier_images then
    update public.products set images=gallery::json where id=target;
   end if;
   stock_next:=p.stock;
   if qty is not null and qty<>p.stock then
    if prior.last_stock is not null and prior.last_stock=p.stock then stock_next:=qty;
    else conflicts:=conflicts+1;qty:=prior.last_stock;end if;
   end if;
   update public.products set price=case when p.price::numeric<>sale then sale::text else p.price end,stock=stock_next,
    name=case when prior.last_title is not null and prior.last_title<>title then title else p.name end,
    blurb=case when prior.last_blurb is not null and prior.last_blurb<>body and body<>'' then body else p.blurb end
   where id=target and (p.price::numeric<>sale or stock_next<>p.stock or prior.last_title<>title or (prior.last_blurb<>body and body<>''));
   if found or adopting or prior.hidden_by_accounting or gallery is distinct from prior.last_supplier_images then changed:=changed+1;end if;
  end if;
  if (r->>'warehouseAt')::timestamptz between now()-interval '36 hours' and now()+interval '1 minute' then
   update public.products set
    leader_stock_updated_at=(r->>'warehouseAt')::timestamptz,
    leader_stock_vic=coalesce((r#>>'{warehouse,VIC}')::int,0),
    leader_stock_nsw=coalesce((r#>>'{warehouse,NSW}')::int,0),
    leader_stock_qld=coalesce((r#>>'{warehouse,QLD}')::int,0),
    leader_stock_sa=coalesce((r#>>'{warehouse,SA}')::int,0),
    leader_stock_wa=coalesce((r#>>'{warehouse,WA}')::int,0),
    buy_price_ex_gst=coalesce((r->>'dealerCost')::numeric,buy_price_ex_gst)
   where id=target and (leader_stock_updated_at is null or leader_stock_updated_at<(r->>'warehouseAt')::timestamptz);
  end if;
  if r ? 'supplierRrp' and r ? 'accountingCost' then
   insert into public.kc_discount_product_rules(product_id,supplier_rrp_inc_gst,accounting_cost_ex_gst)
   values(target,case when (r->>'supplierRrp')::numeric>0 then (r->>'supplierRrp')::numeric end,case when (r->>'accountingCost')::numeric>0 then (r->>'accountingCost')::numeric end)
   on conflict(product_id) do update set supplier_rrp_inc_gst=excluded.supplier_rrp_inc_gst,accounting_cost_ex_gst=excluded.accounting_cost_ex_gst;
  end if;

  insert into links(source_key,product_id,last_stock,last_title,last_blurb,last_supplier_images) values(code,target,qty,title,body,gallery)
  on conflict(source_key) do update set last_stock=excluded.last_stock,last_title=excluded.last_title,last_blurb=excluded.last_blurb,last_supplier_images=excluded.last_supplier_images,last_sync=now();
 end loop;
 perform set_config('kc_catalogue.accounting_pull','0',true);
 return jsonb_build_object('inserted',added,'updated',changed,'skipped',skipped,'conflicts',conflicts);
end $function$
;
