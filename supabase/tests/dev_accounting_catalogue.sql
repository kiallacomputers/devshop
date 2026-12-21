-- DevKC initial snapshot regression check. Roll back all fixtures.
begin;
do $test$
declare items jsonb; first_run jsonb; again jsonb; x jsonb; before_n int; target bigint; old_slug text; prod public.products%rowtype;
begin
 select count(*) into before_n from public.products;
 items:=kc_catalogue.fetch_items();
 first_run:=kc_catalogue.apply_items(items);
 if first_run<> '{"inserted":0,"updated":0,"skipped":0,"conflicts":0}'::jsonb then raise exception 'Unexpected baseline %',first_run;end if;
 again:=kc_catalogue.apply_items(items);
 if again<>first_run then raise exception 'Replay';end if;
 x:=items->0; target:=(x->>'shopId')::bigint;
 select slug into old_slug from public.products where id=target;
 x:=x||jsonb_build_object('name','Test change','price',21.55,'stock',11,'blurb','updated');
 perform kc_catalogue.apply_items(jsonb_build_array(x));
 select * into prod from public.products where id=target;
 if prod.slug<>old_slug or prod.name<>'Test change' or prod.price::numeric<>21.55 or prod.stock<>11 or prod.blurb<>'updated' then raise exception 'Update failed'; end if;
 update public.products set stock=10 where id=target;
 if (kc_catalogue.apply_items(jsonb_build_array(x))->>'conflicts')<>'1' or (select stock from public.products where id=target)<>10 then raise exception 'Stock conflict';end if;
 x:=(x-'shopId')||'{"sku":"DEV-PULL-TEST","key":"sku:DEV-PULL-TEST","images":[]}'::jsonb;
 if kc_catalogue.apply_items(jsonb_build_array(x))->>'inserted'<>'1' then raise exception 'Create failed';end if;
 if kc_catalogue.apply_items(jsonb_build_array(x))->>'inserted'<>'0' then raise exception 'Duplicate';end if;
 if (select count(*) from public.products)<>before_n+1 then raise exception 'Missing products';end if;
end $test$;
select count(*) as links from kc_catalogue.links;
rollback;
