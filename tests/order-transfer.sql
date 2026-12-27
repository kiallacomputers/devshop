begin;
do $$declare u uuid; pid bigint; oid bigint; ticket_id uuid; x jsonb; lines jsonb; packet jsonb; begin
select user_id into strict u from public.orders where user_id is not null limit 1;
select id into strict pid from public.products where active limit 1;
x:=jsonb_build_object('user_id',u,'stripe_session_id','eft:KC-123456789ABC','total',110,'customer_name','Test','customer_email','test@example.invalid');
lines:=jsonb_build_array(jsonb_build_object('product_id',pid,'quantity',1,'price',110,'product_name','Fixture'));
oid:=(public.dev_record_order(x,lines,null,'EFT','KC-123456789ABC')->>'order_id')::bigint;
if (public.dev_record_order(x,lines,null,'EFT','KC-123456789ABC')->>'duplicate') is distinct from 'true' then raise exception 'Duplicate';end if;
select ticket into strict ticket_id from public.dev_order_transfer where order_id=oid;
packet:=public.dev_order_packet(ticket_id);
if packet->>'cents' is distinct from '11000' or not exists(select from public.orders where id=oid and status='pending') then raise exception 'Incorrect pending state';end if;
perform public.dev_transfer_done(ticket_id,false);
perform public.dev_transfer_done(ticket_id,true);
if exists(select from public.accounting_invoices where order_id=oid) or not exists(select from public.orders where id=oid and status='paid') then raise exception 'Bad payment';end if;
end $$;select 'one order, EFT pending to paid, zero shop invoices' result;
rollback;