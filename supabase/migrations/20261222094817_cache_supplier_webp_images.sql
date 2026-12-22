create table kc_catalogue.webp_cache(src text primary key,path text unique,checked timestamptz not null default now(),failed boolean not null);
revoke all on kc_catalogue.webp_cache from public,anon,authenticated;

create function kc_catalogue.local_images(g jsonb) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(coalesce('https://jwnpjwgjmufxipttjqdp.supabase.co/storage/v1/object/public/products/'||c.path,x.u) order by x.n),'[]'::jsonb)
 from jsonb_array_elements_text(g) with ordinality x(u,n)
 left join kc_catalogue.webp_cache c on c.src=x.u
$$;
revoke all on function kc_catalogue.local_images(jsonb) from public,anon,authenticated;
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
  insert into links(source_key,product_id,last_stock,last_title,last_blurb,last_supplier_images) values(code,target,qty,title,body,gallery)
  on conflict(source_key) do update set last_stock=excluded.last_stock,last_title=excluded.last_title,last_blurb=excluded.last_blurb,last_supplier_images=excluded.last_supplier_images,last_sync=now();
 end loop;
 return jsonb_build_object('inserted',added,'updated',changed,'skipped',skipped,'conflicts',conflicts);
end $function$;
create function public.kc_webp_batch(done jsonb default '[]') returns jsonb language plpgsql security definer set search_path='' as $$
declare rec record; old_path text; item record; replacement jsonb; work jsonb;
begin
 if not pg_try_advisory_xact_lock(hashtext('devkc-accounting-pull')) then return '[]'::jsonb;end if;
 for rec in select * from jsonb_to_recordset(done) as x(src text,path text) loop
  if rec.src not like 'https://partner.leadersystems.com.au/Images/%' then raise exception 'Invalid source';end if;
  if rec.path is not null and (rec.path !~ '^leader/[a-f0-9]{64}/[a-f0-9]{64}[.]webp$' or not exists(
   select from storage.objects where bucket_id='products' and name=rec.path and metadata->>'mimetype'='image/webp'
  )) then raise exception 'Missing WebP';end if;
  select path into old_path from kc_catalogue.webp_cache where src=rec.src;
  insert into kc_catalogue.webp_cache as c(src,path,failed) values(rec.src,rec.path,rec.path is null)
  on conflict(src) do update set path=coalesce(excluded.path,c.path),checked=now(),failed=excluded.failed;
  
  if rec.path is not null then
   for item in select l.product_id,l.last_supplier_images as gallery from kc_catalogue.links l
    join public.products p on p.id=l.product_id and p.active and p.images::jsonb=l.last_supplier_images
    where l.last_supplier_images ? rec.src or l.last_supplier_images ? ('https://jwnpjwgjmufxipttjqdp.supabase.co/storage/v1/object/public/products/'||old_path)
    for update of l,p
   loop
    select jsonb_agg(case when u=rec.src or u='https://jwnpjwgjmufxipttjqdp.supabase.co/storage/v1/object/public/products/'||old_path then 'https://jwnpjwgjmufxipttjqdp.supabase.co/storage/v1/object/public/products/'||rec.path else u end order by n)
     into replacement from jsonb_array_elements_text(item.gallery) with ordinality x(u,n);
    if replacement is distinct from item.gallery then
     update public.products set images=replacement::json where id=item.product_id;
     update kc_catalogue.links set last_supplier_images=replacement where product_id=item.product_id;
    end if;
   end loop;
  end if;
 end loop;
 if jsonb_array_length(done)>0 then return '[]'::jsonb;end if;
 with sources as (select distinct coalesce(m.src,x.u) as src from kc_catalogue.links l
 join public.products p on p.id=l.product_id and p.active and p.images::jsonb=l.last_supplier_images
 cross join lateral jsonb_array_elements_text(l.last_supplier_images) x(u)
 left join kc_catalogue.webp_cache m on x.u='https://jwnpjwgjmufxipttjqdp.supabase.co/storage/v1/object/public/products/'||m.path), pending as (
 select a.src,c.path from sources a left join kc_catalogue.webp_cache c on a.src=c.src
 where a.src like 'https://partner.leadersystems.com.au/Images/%'
 and (c.checked is null or c.checked<now()-case when c.failed then interval '6 hours' else interval '24 hours' end)
 order by c.checked nulls first,a.src limit 48)
 select coalesce(jsonb_agg(pending),'[]'::jsonb) into work from pending;
 return work;
end $$;
revoke all on function public.kc_webp_batch(jsonb) from public,anon,authenticated;
grant execute on function public.kc_webp_batch(jsonb) to service_role;