do $$ declare v_id bigint; v_old text; v_row jsonb; v_result jsonb; begin
select p.id,p.price,jsonb_build_object('key',l.source_key,'sku',p.product_code,'name',coalesce(l.last_title,p.name),'blurb',coalesce(l.last_blurb,p.blurb),'price',p.price::numeric+1,'stock',l.last_stock,'supplierRrp',1000,'accountingCost',15) into v_id,v_old,v_row from kc_catalogue.links l join public.products p on p.id=l.product_id where p.active and not coalesce(p.has_variants,false) and p.price ~ '^[0-9]+(\.[0-9]+)?$' limit 1;
if v_id is null then raise exception 'No linked DEV test product'; end if;
begin
 update public.products set price=(v_old::numeric+2)::text where id=v_id;
 if (select price from public.products where id=v_id) is distinct from v_old then raise exception 'Accounting guard failed'; end if;
 v_result:=kc_catalogue.apply_items(jsonb_build_array(v_row));
 if (select price::numeric from public.products where id=v_id)<>v_old::numeric+1 then raise exception 'Sync did not update standard price: %',v_result; end if;
 if not exists(select from public.kc_discount_product_rules where product_id=v_id and supplier_rrp_inc_gst=1000 and accounting_cost_ex_gst=15) then raise exception 'Metadata did not sync'; end if;
 if (select count(*) from kc_catalogue.links where product_id=v_id)<>1 then raise exception 'Duplicate link'; end if;
 raise exception using errcode='ZX001',message='Rollback test changes';
 exception when sqlstate 'ZX001' then null;
end;
if (select price from public.products where id=v_id) is distinct from v_old then raise exception 'Rollback failed'; end if;
end $$;
select 'PASS: guarded manual change, accounting sync and metadata, unique link, rollback' as test, public.kc_discount_page_ids(array(select category_id from public.products where active limit 1),'family','price-asc',1) as catalogue_page;