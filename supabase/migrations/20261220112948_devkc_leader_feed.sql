create table public.leader_feed_runs (
 id bigint generated always as identity primary key,
 started timestamptz not null default now(),
 source text not null,
 matched int not null default 0,
 missing text[] not null default '{}',
 issue text,
 changes jsonb not null default '[]'
);
alter table public.leader_feed_runs enable row level security;
revoke all on public.leader_feed_runs from public, anon, authenticated;
grant select,insert,update on public.leader_feed_runs to service_role;
grant usage on sequence public.leader_feed_runs_id_seq to service_role;

create function public.leader_targets() returns table(
 link bigint, product bigint, variant bigint, sku text, title text, cost numeric, sell numeric, markup numeric
) language sql stable set search_path=public,pg_temp as $$
 select l.id,p.id,v.id,upper(trim(case when v.id is null then l.supplier_sku else v.product_code end)),
 concat_ws(' / ',p.name,v.name),
 case when v.id is null then p.buy_price_ex_gst else v.buy_price_ex_gst end,
 case when v.id is null then p.price::numeric else v.price end,
 (select markup_percent from customer_pricing_levels where key='standard' and active)+coalesce(p.pricing_level_markup_override_percent,0)
 from accounting_product_suppliers l join accounting_suppliers s on l.supplier_id=s.id
 join products p on p.id=l.product_id
 left join product_variants v on v.product_id=p.id
 where l.is_primary and s.name='Leader Systems' and p.active
 and (v.active or (v.id is null and not coalesce(p.has_variants,false)))
$$;

create function public.leader_import(feed jsonb, origin text, fetched timestamptz, preview boolean)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare t record; item jsonb; n int:=0; total int:=0; stock_sum bigint:=0;
 miss text[]:='{}'; pending jsonb:='[]'; price numeric; result jsonb; run bigint;
begin
 perform pg_advisory_xact_lock(hashtext('kc_leader_feed'));
 if feed is null or jsonb_typeof(feed)<>'object' or preview is null then raise exception 'invalid feed'; end if;
 if not preview and exists(select from leader_feed_runs where issue is null and started>=fetched) then raise exception 'stale feed'; end if;
 for t in select a.*,count(*) over(partition by sku) copies from leader_targets() a order by product,variant loop
  total:=total+1;
  item:=feed->t.sku;
  if t.copies<>1 or item is null or t.sku='' then
    miss:=array_append(miss,coalesce(nullif(t.sku,''),'Missing SKU'));
    continue;
  end if;
  if exists(select from unnest(array['vic','nsw','sa','qld','wa']) k where coalesce(item->>k,'') !~ '^[0-9]{1,7}$')
    or coalesce((item->>'cost')::numeric,0)<=0 then raise exception 'invalid feed'; end if;
  n:=n+1;
  stock_sum:=stock_sum+(item->>'vic')::int+(item->>'nsw')::int+(item->>'qld')::int+(item->>'sa')::int+(item->>'wa')::int;
  price:=(item->>'cost')::numeric;
  if price is distinct from t.cost then
   if t.markup is null or price<=0 then raise exception 'invalid pricing'; end if;
   pending:=pending||jsonb_build_array((to_jsonb(t)-'copies')||jsonb_build_object('newCost',price,
    'newSell',greatest(1,round(round(price*(1+t.markup/100),2)*1.1))));
  end if;
  if not preview then
   if t.variant is null then
    update products set leader_stock_vic=(item->>'vic')::int,leader_stock_nsw=(item->>'nsw')::int,
    leader_stock_qld=(item->>'qld')::int,leader_stock_sa=(item->>'sa')::int,leader_stock_wa=(item->>'wa')::int,
    leader_stock_updated_at=now() where id=t.product and active;
   else
    update product_variants set leader_stock_vic=(item->>'vic')::int,leader_stock_nsw=(item->>'nsw')::int,
    leader_stock_qld=(item->>'qld')::int,leader_stock_sa=(item->>'sa')::int,leader_stock_wa=(item->>'wa')::int,
    leader_stock_updated_at=now() where id=t.variant and product_id=t.product and active;
   end if;
   if not found then raise exception 'target changed'; end if;
  end if;
 end loop;
 if n=0 or n*10<total*8 or stock_sum=0 then raise exception 'coverage'; end if;
 if not preview then
  insert into leader_feed_runs(source,matched,missing,changes) values(origin,n,miss,pending) returning id into run;
 end if;
 return jsonb_build_object('matched',n,'missing',miss,'prices',jsonb_array_length(pending),'id',run);
end $$;

create function public.leader_review(run_id bigint, selected text[], decision text, actor text)
returns integer language plpgsql set search_path=public,pg_temp as $$
declare x jsonb; previous jsonb; revised jsonb:='[]'; n int:=0;
begin
 perform pg_advisory_xact_lock(hashtext('kc_leader_feed'));
 if decision not in ('approve','skip') or decision is null or run_id is distinct from
 (select max(id) from leader_feed_runs where issue is null) then raise exception 'stale'; end if;
 for x in select value from jsonb_array_elements((select changes from leader_feed_runs where id=run_id for update)) loop
  if x->>'sku'=any(selected) and not (x?'decision') then
   if decision='approve' then
    perform 1 from accounting_product_suppliers where id=(x->>'link')::bigint for update;
    perform 1 from products where id=(x->>'product')::bigint for update;
    perform 1 from product_variants where id=(x->>'variant')::bigint for update;
    select to_jsonb(t) into previous from leader_targets() t where t.link=(x->>'link')::bigint
     and t.variant is not distinct from (x->>'variant')::bigint;
    if previous is distinct from (x-'newCost'-'newSell') then raise exception 'stale'; end if;
    if x->>'variant' is null then
     update products set buy_price_ex_gst=(x->>'newCost')::numeric,price=x->>'newSell',
      sell_markup_percent=(x->>'markup')::numeric where id=(x->>'product')::bigint;
     update accounting_product_suppliers set buy_price_ex_gst=(x->>'newCost')::numeric,updated_at=now() where id=(x->>'link')::bigint;
    else
     update product_variants set buy_price_ex_gst=(x->>'newCost')::numeric,price=(x->>'newSell')::numeric,updated_at=now()
      where id=(x->>'variant')::bigint;
    end if;
   end if;
   x:=x||jsonb_build_object('decision',decision,'actor',actor,'at',now());
   n:=n+1;
  end if;
  revised:=revised||jsonb_build_array(x);
 end loop;
 if n=0 or n<>cardinality(selected) then raise exception 'stale'; end if;
 update leader_feed_runs set changes=revised where id=run_id;
 return n;
end $$;
revoke execute on function public.leader_targets(),public.leader_import(jsonb,text,timestamptz,boolean),public.leader_review(bigint,text[],text,text) from public,anon,authenticated;
grant execute on function public.leader_targets(),public.leader_import(jsonb,text,timestamptz,boolean),public.leader_review(bigint,text[],text,text) to service_role;
