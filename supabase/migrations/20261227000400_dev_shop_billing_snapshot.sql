alter table public.dev_order_transfer add column billing jsonb;
create function public.dev_transfer_billing() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and old.billing is not null then raise exception 'Order billing already captured';end if;
 -- Use account billing details only. A pickup location or gift recipient is never a payer.
 with matches as (
 select p.*,s.billing_address,s.phone sales_phone,s.company_name
 from public.orders o join auth.users u on u.id=o.user_id
 join public.customer_profiles p on lower(trim(p.email))=lower(trim(o.customer_email))
 left join public.sales_customers s on s.auth_user_id=p.id and lower(trim(s.email))=lower(trim(o.customer_email))
 where o.id=new.order_id and (p.user_id=o.user_id or p.id=o.user_id or
  (p.user_id is null and u.email_confirmed_at is not null and lower(trim(u.email))=lower(trim(o.customer_email))
   and s.auth_user_id=p.id and (s.user_id is null or s.user_id=o.user_id)))
 )
 select jsonb_strip_nulls(jsonb_build_object('first',first_name,'last',last_name,'company',coalesce(nullif(trim(business_name),''),company_name),
 'phone',coalesce(nullif(trim(phone),''),sales_phone),'address',coalesce(nullif(trim(billing_address),''),nullif(concat_ws(E'\n',nullif(trim(address_line_1),''),nullif(trim(address_line_2),''),nullif(trim(concat_ws(' ',suburb,state,postcode)),'')),''))))
 into new.billing from matches where (select count(*) from matches)=1;
 new.billing:=coalesce(new.billing,'{}'::jsonb);
 return new;
end $$;
revoke all on function public.dev_transfer_billing() from public,anon,authenticated;
create trigger dev_capture_billing before insert or update of billing on public.dev_order_transfer for each row execute function public.dev_transfer_billing();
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
 from public.dev_order_transfer t join public.orders o on t.order_id=o.id where t.ticket=p_ticket and o.status not in ('cancelled','refunded')
$function$
;
-- Requeue just the verified DEV test order. No new sale or payment.
update public.dev_order_transfer set billing=null,finished=false where order_id=37 and method='PayTo' and finished;