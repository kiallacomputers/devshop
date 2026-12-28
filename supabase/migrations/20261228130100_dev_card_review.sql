alter table public.dev_payment_review add column checkout_user_id uuid;
CREATE OR REPLACE FUNCTION public.dev_transfer_done(p_ticket uuid, p_paid boolean)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a public.dev_order_transfer;
begin
 select * into strict a from public.dev_order_transfer where ticket=p_ticket for update;
 if a.finished then return;end if;
 if p_paid and a.method='EFT' then update public.orders set status='paid' where id=a.order_id and status='pending';end if;
 update public.dev_order_transfer set sent_at=coalesce(sent_at,now()),checked_at=now(),finished=(a.method in ('PayTo','Card') or p_paid is true) where ticket=p_ticket;
end $function$
;