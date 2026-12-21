create function kc_catalogue.fetch_items() returns jsonb language plpgsql security invoker set search_path=pg_catalog,kc_catalogue as $$
declare resp kc_catalogue.http_response; api text; reader text; payload jsonb;
begin
 select decrypted_secret into strict api from vault.decrypted_secrets where name='accounting_dev_public_key';
 select decrypted_secret into strict reader from vault.decrypted_secrets where name='accounting_dev_catalogue_read';
 perform kc_catalogue.http_set_curlopt('CURLOPT_TIMEOUT_MS','18000');
 select * into resp from kc_catalogue.http(('POST','https://vtfpdpdtqqlobpvankny.supabase.co/rest/v1/rpc/kc_catalogue_export',array[kc_catalogue.http_header('apikey',api)],'application/json',jsonb_build_object('reader',reader)::text)::kc_catalogue.http_request);
 if resp.status<>200 then raise exception 'Accounting returned HTTP %',resp.status; end if;
 payload:=resp.content::jsonb;
 if payload->>'version' is distinct from '1' or jsonb_typeof(payload->'items') is distinct from 'array' or jsonb_array_length(payload->'items')=0 then raise exception 'Invalid catalogue';end if;
 return payload->'items';
end $$;
revoke all on function kc_catalogue.fetch_items() from public,anon,authenticated;
alter table kc_catalogue.links add column last_title text,add column last_blurb text;
create function kc_catalogue.apply_items(items jsonb) returns jsonb language plpgsql set search_path=pg_catalog,kc_catalogue as $$
declare
 r jsonb; p public.products%rowtype; prior kc_catalogue.links%rowtype;
 sku text; code text; target bigint; cat bigint; parent bigint; label text; slug_base text;
 title text; body text; sale numeric; qty int; stock_next int; added int:=0; changed int:=0; skipped int:=0; conflicts int:=0;
begin
 if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)=0 then raise exception 'Empty catalogue';end if;
 if exists(select from jsonb_array_elements(items) i group by upper(trim(i->>'sku')) having count(*)>1)
 or exists(select from jsonb_array_elements(items) i group by i->>'key' having count(*)>1) then raise exception 'Duplicate items';end if;
 for r in select value from jsonb_array_elements(items) order by value->>'key' loop
  sku:=trim(r->>'sku'); code:=r->>'key'; title:=trim(r->>'name'); body:=trim(r->>'blurb');
  sale:=(r->>'price')::numeric; qty:=(r->>'stock')::integer;
  if nullif(sku,'') is null or nullif(code,'') is null or nullif(title,'') is null or sale is null or sale<=0 or sale>99999999 or qty<0 or qty>32767 then
   skipped:=skipped+1;continue;
  end if;
  select * into prior from links where source_key=code;
  target:=coalesce(prior.product_id,(r->>'shopId')::bigint);
  if target is null then
   if exists(select from public.products where upper(trim(product_code))=upper(sku)) or exists(select from public.product_variants where upper(trim(product_code))=upper(sku)) then
    skipped:=skipped+1;continue;
   end if;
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
    (select coalesce(json_agg(u),'[]'::json) from jsonb_array_elements_text(case when jsonb_typeof(r->'images')='array' then r->'images' else '[]' end) u
     where u ~* '^https://([a-z0-9-]+[.])*leadersystems[.]com[.]au/'),
    true,false,false,coalesce((r#>>'{warehouse,VIC}')::int,0),coalesce((r#>>'{warehouse,NSW}')::int,0),
    coalesce((r#>>'{warehouse,QLD}')::int,0),coalesce((r#>>'{warehouse,SA}')::int,0),coalesce((r#>>'{warehouse,WA}')::int,0))
    returning id into target;
   added:=added+1;
  else
   select * into p from public.products where id=target for update;
   if not found or not p.active or p.has_variants or upper(trim(p.product_code)) is distinct from upper(sku)
    or exists(select from public.product_variants where product_id=target)
    or exists(select from links where product_id=target and source_key<>code) then skipped:=skipped+1;continue;end if;
   stock_next:=p.stock;
   if qty is not null and qty<>p.stock then
    if prior.last_stock is not null and prior.last_stock=p.stock then stock_next:=qty;
    else conflicts:=conflicts+1;qty:=prior.last_stock;end if;
   end if;
   update public.products set price=case when p.price::numeric<>sale then sale::text else p.price end,stock=stock_next,
    name=case when prior.last_title is not null and prior.last_title<>title then title else p.name end,
    blurb=case when prior.last_blurb is not null and prior.last_blurb<>body and body<>'' then body else p.blurb end
   where id=target and (p.price::numeric<>sale or stock_next<>p.stock or prior.last_title<>title or (prior.last_blurb<>body and body<>''));
   if found then changed:=changed+1;end if;
  end if;
  insert into links(source_key,product_id,last_stock,last_title,last_blurb) values(code,target,qty,title,body)
  on conflict(source_key) do update set last_stock=excluded.last_stock,last_title=excluded.last_title,last_blurb=excluded.last_blurb,last_sync=now();
 end loop;
 return jsonb_build_object('inserted',added,'updated',changed,'skipped',skipped,'conflicts',conflicts);
end $$;
revoke all on function kc_catalogue.apply_items(jsonb) from public,anon,authenticated;
create function kc_catalogue.run_daily() returns void language plpgsql set search_path=pg_catalog,kc_catalogue as $$
declare result jsonb; job bigint;
begin
 if not pg_try_advisory_xact_lock(hashtext('devkc-accounting-pull')) then return;end if;
 if exists(select from runs where status='complete' and (started at time zone 'Australia/Sydney')::date=(now() at time zone 'Australia/Sydney')::date) then return;end if;
 insert into runs(status) values('running') returning id into job;
 begin
  result:=kc_catalogue.apply_items(kc_catalogue.fetch_items());
  update runs set status='complete',inserted=(result->>'inserted')::int,updated=(result->>'updated')::int,
   skipped=(result->>'skipped')::int,conflicts=(result->>'conflicts')::int where id=job;
 exception when others then
  update runs set status='failed',issue='Import rolled back. Check catalogue access and data. SQLSTATE '||sqlstate where id=job;
 end;
end $$;
revoke all on function kc_catalogue.run_daily() from public,anon,authenticated;
create function public.dev_accounting_pull_history() returns jsonb language sql security definer stable set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(r) order by r.id desc),'[]') from (select * from kc_catalogue.runs order by id desc limit 20) r;
$$;
revoke all on function public.dev_accounting_pull_history() from public,anon,authenticated;
grant execute on function public.dev_accounting_pull_history() to service_role;
select cron.schedule('devkc-accounting-catalogue','0 19 * * *','select kc_catalogue.run_daily()');
