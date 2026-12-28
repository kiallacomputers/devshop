set local lock_timeout='5s';
alter table public.orders add column signature_service_confirmed_at timestamptz;
create function public.dev_cart_delivery(zip text,cart jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare payload jsonb; result jsonb;
begin
 if zip !~ '^[0-9]{4}$' or jsonb_typeof(cart) is distinct from 'array' or jsonb_array_length(cart) not between 1 and 100 then raise exception 'Invalid cart'; end if;
 select jsonb_agg(jsonb_build_object('key',l.source_key,'code',p.product_code,'qty',c.quantity)) into payload
 from jsonb_to_recordset(cart) c(id bigint,quantity int) join kc_catalogue.links l on l.product_id=c.id
 join public.products p on p.id=l.product_id
 where not l.hidden_by_accounting and p.active and coalesce(p.stock,0)<=0 and not coalesce(p.has_variants,false) and c.quantity between 1 and 100;
 if jsonb_array_length(payload) is distinct from jsonb_array_length(cart) then return public.dev_delivery_policy(zip);end if;
 result:=kc_catalogue.accounting_request('delivery',zip,payload::text);
 if jsonb_typeof(result->'freight') is distinct from 'object' then raise exception 'Delivery unavailable';end if;
 return result;
end $$;
revoke all on function public.dev_cart_delivery(text,jsonb) from public,anon,authenticated;
grant execute on function public.dev_cart_delivery(text,jsonb) to service_role;