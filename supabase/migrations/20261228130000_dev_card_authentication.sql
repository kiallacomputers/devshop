-- DEV only. Preserve existing EFT/PayTo packets exactly.
alter table public.dev_order_transfer drop constraint dev_order_transfer_method_check,
 add column three_ds text,
 add constraint dev_order_transfer_method_check check (
 (method in ('PayTo','EFT') and three_ds is null) or (method='Card' and three_ds is not distinct from 'authenticated'));
CREATE OR REPLACE FUNCTION public.dev_record_order(p_order jsonb, p_items jsonb, p_quote_id bigint, p_method text, p_reference text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare result jsonb; oid bigint;
begin
 if p_method='Card' and (p_order->>'three_ds' is distinct from 'authenticated' or coalesce(p_order->>'stripe_session_id','') !~ '^cs_test_[a-zA-Z0-9]+$') then raise exception 'Authenticated test card required';end if;
 if p_method not in ('PayTo','EFT','Card') or p_reference is null or (p_method='EFT' and (p_reference !~ '^KC-[A-F0-9]{12}$' or p_order->>'stripe_session_id' is distinct from 'eft:'||p_reference)) or (p_method in ('PayTo','Card') and (p_reference !~ '^pi_[a-zA-Z0-9]+$' or p_order->>'stripe_session_id' not like 'cs_test_%')) then raise exception 'Invalid reference';end if;
 result:=public.kc_process_stripe_order(p_order,p_items,p_quote_id);
 oid:=(result->>'order_id')::bigint;
 if not (result->>'duplicate')::boolean then
  if p_method='EFT' then update public.orders set status='pending' where id=oid; end if;
  insert into public.dev_order_transfer(order_id,method,reference,three_ds) values(oid,p_method,p_reference,p_order->>'three_ds');
 end if;
 return result;
end $function$
 ;
CREATE OR REPLACE FUNCTION public.dev_order_packet(p_ticket uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select jsonb_build_object('id',o.id,'method',t.method,'reference',t.reference,'date',(o.created_at at time zone 'Australia/Sydney')::date,
 'billing',t.billing,'customer',o.customer_name,'email',o.customer_email,'shipping',concat_ws(', ',o.shipping_address_line_1,o.shipping_address_line_2,o.shipping_suburb,o.shipping_state,o.shipping_postcode),
 'delivery',o.shipping_method,'freight',round(coalesce(o.shipping_cost,0)*100),'cents',round(o.total*100),
 'items',(select jsonb_agg(jsonb_build_object('code',i.product_code,'description',i.product_name,'qty',i.quantity,'cents',round(i.price*100)) order by i.id) from public.order_items i where i.order_id=o.id))
 || case when t.method='Card' then jsonb_build_object('threeDS',t.three_ds) else '{}'::jsonb end
 from public.dev_order_transfer t join public.orders o on t.order_id=o.id where t.ticket=p_ticket and o.status not in ('cancelled','refunded')
$function$
 ;