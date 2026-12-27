begin;
do $test$
declare a jsonb; result jsonb; 
begin
 select jsonb_build_object('key',l.source_key,'shopId',p.id,'sku',p.product_code,'name',p.name,'price',p.price,'blurb',p.blurb) into strict a
 from public.products p join kc_catalogue.links l on l.product_id=p.id where p.id=7 and p.featured;
 perform kc_catalogue.apply_items(jsonb_build_array(a));
 if not (select featured from public.products where id=7) then raise exception 'Legacy flag lost'; end if;
 result:=kc_catalogue.apply_items(jsonb_build_array(a||'{"featured":false}'));
 if (result->>'updated')::int<>1 or (select featured from public.products where id=7) is distinct from false then raise exception 'Removal failed %',result;end if;
 perform kc_catalogue.apply_items(jsonb_build_array(a||'{"featured":true}'));
 if (select featured from public.products where id=7) is distinct from true then raise exception 'Feature failed';end if;
 perform kc_catalogue.apply_items('[{"key":"shop:7","sku":"SJEMACA2337","hidden":true}]');
 if exists(select from public.products where id=7 and active and featured) then raise exception 'Hidden item visible';end if;
 perform kc_catalogue.apply_items(jsonb_build_array(a||'{"featured":false}'));
 if not exists(select from public.products where id=7 and active and not featured) then raise exception 'Restore failed';end if;
 perform kc_catalogue.apply_items('[{"key":"sku:KCSTARTEST2700","sku":"KCSTARTEST2700","name":"KC star test 2700","price":100,"category":"General","featured":true}]');
 if not exists(select from public.products where product_code='KCSTARTEST2700' and active and featured) then raise exception 'New product failed';end if;
end $test$;
select 'passed' featured_test;
rollback;
