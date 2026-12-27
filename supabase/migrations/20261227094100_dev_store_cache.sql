CREATE OR REPLACE FUNCTION kc_catalogue.accounting_request(op text, zip text default '', known text default '')
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'kc_catalogue'
AS $function$
declare resp kc_catalogue.http_response; api text; reader text; payload jsonb;
begin
 select decrypted_secret into strict api from vault.decrypted_secrets where name='accounting_dev_public_key';
 select decrypted_secret into strict reader from vault.decrypted_secrets where name='accounting_dev_catalogue_read';
 perform kc_catalogue.http_set_curlopt('CURLOPT_TIMEOUT_MS','18000');
 select * into resp from kc_catalogue.http(('POST','https://vtfpdpdtqqlobpvankny.supabase.co/rest/v1/rpc/kc_dev_store',array[kc_catalogue.http_header('apikey',api)],'application/json',jsonb_build_object('reader',reader,'operation',op,'postcode',zip,'known',known)::text)::kc_catalogue.http_request);
 if resp.status<>200 then raise exception 'Accounting returned HTTP %',resp.status; end if;
 payload:=resp.content::jsonb;
 return payload;
end $function$;
revoke all on function kc_catalogue.accounting_request(text,text,text) from public,anon,authenticated;
create table kc_catalogue.store_state(singleton boolean primary key check(singleton),stamp text,checked_at timestamptz);
insert into kc_catalogue.store_state values(true,null,null);
create table kc_catalogue.store_prices(product_id bigint primary key references public.products(id) on delete cascade, tiers jsonb not null, rrp numeric, fingerprint text not null);
revoke all on kc_catalogue.store_state,kc_catalogue.store_prices from public,anon,authenticated;
create or replace function public.dev_delivery_policy(zip text default '') returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if zip<>'' and zip !~ '^[0-9]{4}$' then raise exception 'Invalid postcode';end if;
 result:=kc_catalogue.accounting_request('delivery',zip);
 if jsonb_typeof(result->'freight') is distinct from 'object' then raise exception 'Delivery unavailable';end if;
 return result;
end $$;
create or replace function public.dev_store_photo(photo text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if photo is null or length(photo)>100 or not exists(select from public.products p where p.active and p.images::jsonb ? ('https://devkc.kiallacomputers.com.au/api/store-photo/'||photo)) then return null;end if;
 return kc_catalogue.accounting_request('photo','',photo);
end $$;
revoke all on function public.dev_delivery_policy(text),public.dev_store_photo(text) from public,anon,authenticated;
grant execute on function public.dev_delivery_policy(text),public.dev_store_photo(text) to service_role;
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
  if jsonb_typeof(r->'images')='array' and jsonb_array_length(r->'images')>0 and not exists(
    select from jsonb_array_elements_text(r->'images') f where f !~ '^https://(jwnpjwgjmufxipttjqdp|vtfpdpdtqqlobpvankny)[.]supabase[.]co/storage/v1/object/public/' or f is null)
  then gallery:=r->'images';end if;
  if jsonb_typeof(r->'photoIds')='array' and jsonb_array_length(r->'photoIds')>0 then
   select jsonb_agg('https://devkc.kiallacomputers.com.au/api/store-photo/'||x order by ord) into gallery
   from jsonb_array_elements_text(r->'photoIds') with ordinality z(x,ord) where x ~ '^[a-zA-Z0-9_-]{1,100}$';
  end if;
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
  if target is null or r->>'customCategory'='true' then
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
   if cat is null then raise exception 'Check category name'; end if;
  else cat:=null;end if;
  if target is null then
   slug_base:=trim(both '-' from regexp_replace(lower(sku),'[^a-z0-9]+','-','g'));
   if cat is null or slug_base='' or exists(select from public.products where slug=slug_base) then skipped:=skipped+1;continue;end if;
   insert into public.products(name,product_code,slug,category_id,blurb,description,price,stock,brand,mpn,gtin,images,active,featured,refurbished,
    leader_stock_vic,leader_stock_nsw,leader_stock_qld,leader_stock_sa,leader_stock_wa)
   values(title,sku,slug_base,cat,coalesce(body,title),jsonb_build_array(jsonb_build_object('type','paragraph','text',coalesce(body,title)))::json,
    sale::text,coalesce(qty,0),r->>'brand',r->>'mpn',r->>'gtin',
    coalesce(gallery,'[]'::jsonb)::json,
    true,coalesce(r->'featured'='true'::jsonb,false),false,coalesce((r#>>'{warehouse,VIC}')::int,0),coalesce((r#>>'{warehouse,NSW}')::int,0),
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
   if gallery is not null and p.images::jsonb is distinct from gallery then
    update public.products set images=gallery::json where id=target;
   end if;
   stock_next:=p.stock;
   if qty is not null and qty<>p.stock then
    if prior.last_stock is null or prior.last_stock=p.stock or qty<=p.stock then stock_next:=qty;
    else conflicts:=conflicts+1;qty:=prior.last_stock;end if;
   end if;
   update public.products set
    featured=case when jsonb_typeof(r->'featured')='boolean' then (r->>'featured')::boolean else p.featured end,
    price=case when p.price::numeric<>sale then sale::text else p.price end,stock=stock_next,
    name=title, blurb=coalesce(nullif(body,''),p.blurb),category_id=coalesce(cat,p.category_id)
   where id=target and (p.name is distinct from title or p.blurb is distinct from coalesce(nullif(body,''),p.blurb) or
    (cat is not null and p.category_id<>cat) or (jsonb_typeof(r->'featured')='boolean' and p.featured is distinct from (r->'featured'='true'::jsonb)) or p.price::numeric<>sale or stock_next<>p.stock);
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
  update public.products set
    description=case when jsonb_typeof(r->'description')='array' then (r->'description')::json else description end,
    weight_kg=coalesce(nullif(r#>>'{parcel,weight_kg}','')::numeric,weight_kg),
    length_cm=coalesce(nullif(r#>>'{parcel,length_cm}','')::numeric,length_cm),
    width_cm=coalesce(nullif(r#>>'{parcel,width_cm}','')::numeric,width_cm),
    height_cm=coalesce(nullif(r#>>'{parcel,height_cm}','')::numeric,height_cm)
  where id=target;
  if jsonb_typeof(r->'tiers')='object' then
   insert into store_prices(product_id,tiers,rrp,fingerprint) values(target,r->'tiers',(r->>'supplierRrp')::numeric,md5(r::text))
   on conflict(product_id) do update set tiers=excluded.tiers,rrp=excluded.rrp,fingerprint=excluded.fingerprint;
  end if;
  insert into links(source_key,product_id,last_stock,last_title,last_blurb,last_supplier_images) values(code,target,qty,title,body,gallery)
  on conflict(source_key) do update set last_stock=excluded.last_stock,last_title=excluded.last_title,last_blurb=excluded.last_blurb,last_supplier_images=excluded.last_supplier_images,last_sync=now();
 end loop;
 perform set_config('kc_catalogue.accounting_pull','0',true);
 return jsonb_build_object('inserted',added,'updated',changed,'skipped',skipped,'conflicts',conflicts);
end $function$
;
create or replace function kc_catalogue.refresh_store(force_full boolean default false)
returns jsonb language plpgsql set search_path='pg_catalog','kc_catalogue' as $$
declare feed jsonb; stamp_before text; batch jsonb; result jsonb; hidden_count int;
begin
 if not pg_try_advisory_xact_lock(hashtext('devkc-accounting-pull')) then raise exception 'Catalogue refresh in progress' using errcode='55P03';end if;
 select stamp into stamp_before from store_state where singleton;
 feed:=kc_catalogue.accounting_request('catalogue','',case when force_full then '' else coalesce(stamp_before,'') end);
 if feed->>'unchanged'='true' and stamp_before=feed->>'stamp' then
  return jsonb_build_object('inserted',0,'updated',0,'skipped',0,'conflicts',0,'stamp',stamp_before);
 end if;
 if (feed->>'version'='2' and jsonb_typeof(feed->'items')='array' and length(feed->>'stamp')>0) is not true then raise exception 'Incomplete feed';end if;
 if exists(select from jsonb_array_elements(feed->'items') v where v->>'hidden' is distinct from 'true' and
 (nullif(trim(v->>'sku'),'') is null or nullif(v->>'key','') is null or jsonb_typeof(v->'tiers') is distinct from 'object' or (v->>'price')::numeric<=0))
 or exists(select from jsonb_array_elements(feed->'items') v where v->>'hidden' is distinct from 'true' group by upper(trim(v->>'sku')) having count(*)>1) then raise exception 'Invalid or duplicate listings';end if;
 select jsonb_agg(v) into batch from jsonb_array_elements(feed->'items') v
 left join links l on l.source_key=v->>'key' left join public.products p on p.id=l.product_id left join store_prices sp on sp.product_id=p.id
 where v->>'hidden' is distinct from 'true' and (force_full or p.active is not true or sp.fingerprint is distinct from md5(v::text) or p.featured is distinct from (v->>'featured')::boolean or p.price::numeric<>(v->>'price')::numeric);
 if batch is not null then result:=kc_catalogue.apply_items(batch);
 else result:='{"inserted":0,"updated":0,"skipped":0,"conflicts":0}';end if;
 -- A listing which could not be matched is never made available for checkout.
 with allowed as (select l.product_id from jsonb_array_elements(feed->'items') v join links l on l.source_key=v->>'key'
 join public.products p on p.id=l.product_id and upper(trim(p.product_code))=upper(trim(v->>'sku')) where v->>'hidden' is distinct from 'true'),
 hidden as (update public.products p set active=false,featured=false where active and not exists(select from allowed a where a.product_id=p.id) returning p.id)
 update links l set hidden_by_accounting=true,last_sync=now() from hidden h where h.id=l.product_id;
 get diagnostics hidden_count=row_count;
 update store_state set stamp=case when (result->>'skipped')::int>0 then null else feed->>'stamp' end,checked_at=now() where singleton;
 return result||jsonb_build_object('updated',(result->>'updated')::int+hidden_count,'stamp',feed->>'stamp');
end $$;
revoke all on function kc_catalogue.refresh_store(boolean) from public,anon,authenticated;
create or replace function public.dev_validate_store() returns jsonb language sql security definer set search_path='' as $$ select kc_catalogue.refresh_store(false) $$;
revoke all on function public.dev_validate_store() from public,anon,authenticated;
grant execute on function public.dev_validate_store() to service_role;

CREATE OR REPLACE FUNCTION public.dev_manual_accounting_pull(issued bigint, nonce uuid, signature text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'kc_catalogue'
AS $function$
declare
 signing_key text;
 expected text;
 job bigint;
 result jsonb;
begin
 if issued is null or nonce is null or length(signature) is distinct from 64
 or abs(extract(epoch from clock_timestamp())-issued)>60
 then raise exception 'Invalid sync request' using errcode='42501'; end if;
 select encode(sha256(convert_to(decrypted_secret,'UTF8')),'hex') into strict signing_key
 from vault.decrypted_secrets where name='accounting_dev_catalogue_read';
 expected:=encode(extensions.hmac('devkc:manual:v1:'||issued||':'||nonce,signing_key,'sha256'),'hex');
 if sha256(convert_to(signature,'UTF8')) is distinct from sha256(convert_to(expected,'UTF8'))
 then raise exception 'Invalid sync request' using errcode='42501'; end if;
 if not pg_try_advisory_xact_lock(hashtext('devkc-accounting-pull')) then
   return jsonb_build_object('status','busy');
 end if;
 if exists(select from runs where manual_id=nonce) then
   raise exception 'Expired sync request' using errcode='42501';
 end if;
 insert into runs(status,manual_id) values('running',nonce) returning id into job;
 begin
  result:=kc_catalogue.refresh_store(false);
  update runs set status='complete',inserted=(result->>'inserted')::int,updated=(result->>'updated')::int,
   skipped=(result->>'skipped')::int,conflicts=(result->>'conflicts')::int where id=job;
  return result||jsonb_build_object('status','complete');
 exception when others then
  update runs set status='failed',issue='Manual sync rolled back. SQLSTATE '||sqlstate where id=job;
  return jsonb_build_object('status','failed');
 end;
end $function$
;
CREATE OR REPLACE FUNCTION kc_catalogue.run_daily()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'kc_catalogue'
AS $function$
declare result jsonb; job bigint;
begin
 if not pg_try_advisory_xact_lock(hashtext('devkc-accounting-pull')) then return;end if;
 if exists(select from runs where manual_id is null and status='complete' and (started at time zone 'Australia/Sydney')::date=(now() at time zone 'Australia/Sydney')::date) then return;end if;
 insert into runs(status) values('running') returning id into job;
 begin
  result:=kc_catalogue.refresh_store(true);
  update runs set status='complete',inserted=(result->>'inserted')::int,updated=(result->>'updated')::int,
   skipped=(result->>'skipped')::int,conflicts=(result->>'conflicts')::int where id=job;
 exception when others then
  update runs set status='failed',issue='Import rolled back. Check catalogue access and data. SQLSTATE '||sqlstate where id=job;
 end;
end $function$
;
CREATE OR REPLACE FUNCTION public.kc_priced_products(p_key text, p_ids bigint[] DEFAULT NULL::bigint[], p_categories bigint[] DEFAULT NULL::bigint[])
 RETURNS TABLE(id bigint, name text, details jsonb)

 LANGUAGE sql stable security definer SET search_path TO '' AS $$
 select p.id,p.name,jsonb_build_object('price',coalesce((s.tiers->>case when p_key='staff' then 'family' else p_key end)::numeric,p.price::numeric),'standardPrice',p.price::numeric,'rrp',s.rrp)
 from public.products p join kc_catalogue.store_prices s on s.product_id=p.id
 where p.active and (p_ids is null or p.id=any(p_ids)) and (p_categories is null or p.category_id=any(p_categories))
$$;
revoke all on function public.kc_priced_products(text,bigint[],bigint[]) from public,anon,authenticated;
grant execute on function public.kc_priced_products(text,bigint[],bigint[]) to service_role;
select kc_catalogue.refresh_store(true);
select cron.schedule('devkc-store-refresh','* * * * *',$job$select kc_catalogue.refresh_store(false);$job$);

do $stop$
declare r record;
begin
 for r in select jobid from cron.job where jobname in ('devkc-business-daily','devkc-invoice-reminders') loop
  perform cron.alter_job(r.jobid,active:=false);
 end loop;
 for r in select oid::regprocedure sig from pg_proc where pronamespace='public'::regnamespace and proname in
 ('kc_run','devkc_daily_reminders','issue_direct_invoice','post_paid_order_atomic','post_invoice_receipt','post_paid_order','process_paid_order','reserve_invoice_checkout','reserve_product_credit','confirm_product_credit','retry_unposted_paid_orders','reserve_credit_items') loop
  execute format('revoke execute on function %s from public,anon,authenticated,service_role',r.sig);
 end loop;
end $stop$;

create table public.dev_payment_review(event_id text primary key,kind text not null,object_id text not null,created_at timestamptz default now());
alter table public.dev_payment_review enable row level security;
revoke all on public.dev_payment_review from public,anon,authenticated;
grant select,insert on public.dev_payment_review to service_role;
