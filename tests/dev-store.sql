begin;
do $check$
declare n int; a jsonb; r jsonb; pid bigint; f boolean;
begin
select count(*) into n from public.products where active;
if n=0 or (select count(*) from public.kc_priced_products('standard'))<>n or
exists(select from public.products p left join kc_catalogue.store_prices s on p.id=s.product_id where p.active and (s.tiers->>'standard')::numeric is distinct from p.price::numeric)
then raise exception 'Catalogue mismatch %',n;end if;
select v,p.id,p.featured into strict a,pid,f from jsonb_array_elements(kc_catalogue.accounting_request('catalogue')->'items') v join kc_catalogue.links l on l.source_key=v->>'key' join public.products p on p.id=l.product_id where p.active and not p.featured limit 1;
perform kc_catalogue.apply_items(jsonb_build_array(a||'{"featured":true}'));
if not (select featured from public.products where id=pid) then raise exception 'Feature failed';end if;
perform kc_catalogue.apply_items(jsonb_build_array(a||'{"hidden":true}'));
if (select active from public.products where id=pid) then raise exception 'Hide failed';end if;
perform kc_catalogue.apply_items(jsonb_build_array(a));
if not exists(select from public.products where id=pid and active and not featured) then raise exception 'Restore failed';end if;
if (public.dev_delivery_policy('3564')#>>'{local,flat_rate}')::numeric<>16.50 then raise exception 'Freight'; end if;
end $check$;
rollback;