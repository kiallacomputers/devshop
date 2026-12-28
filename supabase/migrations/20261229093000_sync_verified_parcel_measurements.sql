-- Only revise previously supplied values while the shop still matches our last write.
alter table kc_catalogue.links add column if not exists synced_parcel jsonb;
create or replace function kc_catalogue.fill_parcel(target_id bigint, parcel jsonb, previous jsonb)
returns jsonb language plpgsql set search_path='' as $f$
declare p public.products%rowtype; result jsonb:=coalesce(previous,'{}'); key text; num numeric;
begin
 if jsonb_typeof(parcel) is distinct from 'object' then return result; end if;
 select * into strict p from public.products where id=target_id for update;
 foreach key in array array['weight_kg','length_cm','width_cm','height_cm'] loop
  if previous ? key and previous->key is distinct from to_jsonb(p)->key then result:=result-key; end if;
  if coalesce(parcel->>key,'') !~ '^[0-9]{1,3}([.][0-9]{1,20})?$' then continue;end if;
  num:=(parcel->>key)::numeric;
  if num not between 0.001 and 500 then continue;end if;
  if coalesce((to_jsonb(p)->>key)::numeric,0)<=0 or previous->key=to_jsonb(p)->key then
   result:=result||jsonb_build_object(key,num);
  else result:=result-key; end if;
 end loop;
 if result<>'{}' and not (to_jsonb(p) @> result) then
  update public.products set
   weight_kg=coalesce((result->>'weight_kg')::numeric,weight_kg),
   length_cm=coalesce((result->>'length_cm')::numeric,length_cm),
   width_cm=coalesce((result->>'width_cm')::numeric,width_cm),
   height_cm=coalesce((result->>'height_cm')::numeric,height_cm)
  where id=target_id;
 end if;
 return result;
end $f$;
revoke all on function kc_catalogue.fill_parcel(bigint,jsonb,jsonb) from public,anon,authenticated;
do $edit$
declare src text:=pg_get_functiondef('kc_catalogue.apply_items(jsonb)'::regprocedure);
begin
 if strpos(src,$old$description end,
    weight_kg=coalesce(nullif(r#>>'{parcel,weight_kg}','')::numeric,weight_kg),
    length_cm=coalesce(nullif(r#>>'{parcel,length_cm}','')::numeric,length_cm),
    width_cm=coalesce(nullif(r#>>'{parcel,width_cm}','')::numeric,width_cm),
    height_cm=coalesce(nullif(r#>>'{parcel,height_cm}','')::numeric,height_cm)$old$)=0 then raise exception 'Unexpected apply_items definition'; end if;
 src:=replace(src,$old$description end,
    weight_kg=coalesce(nullif(r#>>'{parcel,weight_kg}','')::numeric,weight_kg),
    length_cm=coalesce(nullif(r#>>'{parcel,length_cm}','')::numeric,length_cm),
    width_cm=coalesce(nullif(r#>>'{parcel,width_cm}','')::numeric,width_cm),
    height_cm=coalesce(nullif(r#>>'{parcel,height_cm}','')::numeric,height_cm)$old$,$new$description end$new$);
 if strpos(src,$old$  insert into links(source_key,product_id,last_stock,last_title,last_blurb,last_supplier_images) values(code,target,qty,title,body,gallery)$old$)=0 then raise exception 'Unexpected apply_items definition'; end if;
 src:=replace(src,$old$  insert into links(source_key,product_id,last_stock,last_title,last_blurb,last_supplier_images) values(code,target,qty,title,body,gallery)$old$,$new$  insert into links(source_key,product_id,last_stock,last_title,last_blurb,last_supplier_images,synced_parcel) values(code,target,qty,title,body,gallery,kc_catalogue.fill_parcel(target,r->'parcel',prior.synced_parcel))$new$);
 if strpos(src,$old$do update set last_stock=excluded.last_stock$old$)=0 then raise exception 'Unexpected apply_items definition'; end if;
 src:=replace(src,$old$do update set last_stock=excluded.last_stock$old$,$new$do update set synced_parcel=excluded.synced_parcel,last_stock=excluded.last_stock$new$);
 execute src;
end $edit$;
do $edit$
declare src text:=pg_get_functiondef('public.kc_shop_link_status(bigint,uuid,text)'::regprocedure);
begin
 if strpos(src,$old$'key',l.source_key$old$)=0 then raise exception 'Unexpected link definition'; end if;
 src:=replace(src,$old$'key',l.source_key$old$,$new$'key',l.source_key,'missingFreight',(coalesce(p.weight_kg,0)<=0 or coalesce(p.length_cm,0)<=0 or coalesce(p.width_cm,0)<=0 or coalesce(p.height_cm,0)<=0)$new$);
 execute src;
end $edit$;
