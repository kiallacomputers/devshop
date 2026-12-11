create unique index if not exists accounting_journals_original_order_uidx on public.accounting_journals(source_id) where source_type='order' and reversal_of_id is null;
CREATE OR REPLACE FUNCTION public.post_paid_order_atomic(p_order_id bigint)
 RETURNS accounting_invoices
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare o public.orders%rowtype; inv public.accounting_invoices%rowtype; jid bigint; d date; t numeric; g numeric; sub numeric; cost numeric; bank bigint; sales bigint; gst bigint; stock bigint; cogs bigint; delta numeric; gst_delta numeric;
begin
select * into strict o from public.orders where id=p_order_id for update;
select * into inv from public.accounting_invoices where order_id=o.id;
if found then return inv; end if;
if o.status <> 'paid' or o.total <= 0 then raise exception 'Order must be paid with positive total'; end if;
d := (coalesce(o.created_at,now()) at time zone 'UTC')::date;
lock table public.accounting_periods in share mode;
if exists(select 1 from public.accounting_periods where status='closed' and d between start_date and end_date) then raise exception 'Accounting period closed'; end if;
select id into strict bank from public.accounting_accounts where system_key='bank' and active;
select id into strict sales from public.accounting_accounts where system_key='sales_revenue' and active;
select id into strict gst from public.accounting_accounts where system_key='gst_collected' and active;
select id into strict stock from public.accounting_accounts where system_key='inventory' and active;
select id into cogs from public.accounting_accounts where system_key='cost_of_goods_sold' and active;
if cogs is null then select id into strict cogs from public.accounting_accounts where code='5000' and active; end if;
t:=round(o.total,2); g:=round(t/11,2); sub:=t-g;
if not exists(select 1 from public.order_items where order_id=o.id) then raise exception 'Missing order items'; end if;
select coalesce(sum(i.quantity*round(coalesce(p.buy_price_ex_gst,0),2)),0) into cost from public.order_items i left join public.products p on p.id=i.product_id where i.order_id=o.id and i.quantity>0;
insert into public.accounting_journals(journal_date,reference,description,source_type,source_id,status,posted_at) values(d,'Order #'||o.id,'Paid online order #'||o.id,'order',o.id::text,'posted',now()) returning id into jid;
insert into public.accounting_journal_lines(journal_id,account_id,description,debit,credit,sort_order) select jid,a,descr,db,cr,n from (values(bank,'Stripe payment — order #'||o.id,t,0::numeric,0),(sales,'Sales revenue ex GST',0,sub,1),(gst,'GST collected',0,g,2),(cogs,'COGS — order #'||o.id,cost,0,3),(stock,'Inventory issued — order #'||o.id,0,cost,4)) v(a,descr,db,cr,n) where db>0 or cr>0;
insert into public.accounting_invoices(order_id,customer_user_id,customer_name,customer_email,invoice_date,status,subtotal,gst_amount,total,paid_amount,payment_method,payment_reference,journal_id) values(o.id,o.user_id,o.customer_name,o.customer_email,d,'paid',sub,g,t,t,'Stripe',o.stripe_session_id,jid) returning * into inv;
insert into public.accounting_invoice_lines(invoice_id,product_id,description,sku,quantity,unit_price,line_total,gst_amount,sort_order) select inv.id,product_id,coalesce(product_name,'Product'),product_code,quantity,price,round(quantity*price,2),round(round(quantity*price,2)/11,2),row_number() over(order by id)::int-1 from public.order_items where order_id=o.id;
insert into public.accounting_invoice_lines(invoice_id,description,quantity,unit_price,line_total,gst_amount,sort_order) select inv.id,descr,1,amount,amount,round(amount/11,2),100000+n from (values('Delivery',o.shipping_cost,1),('Processing Fee',o.processing_fee,2)) v(descr,amount,n) where amount>0;
select t-coalesce(sum(line_total),0) into delta from public.accounting_invoice_lines where invoice_id=inv.id;
if delta<>0 then insert into public.accounting_invoice_lines(invoice_id,description,quantity,unit_price,line_total,gst_amount,sort_order) values(inv.id,case when delta>0 then 'Order Adjustment' else 'Order Discount' end,1,delta,delta,round(delta/11,2),100003); end if;
select g-coalesce(sum(gst_amount),0) into gst_delta from public.accounting_invoice_lines where invoice_id=inv.id;
if gst_delta<>0 then update public.accounting_invoice_lines set gst_amount=gst_amount+gst_delta where id=(select id from public.accounting_invoice_lines where invoice_id=inv.id order by abs(line_total) desc,id limit 1); end if;
insert into public.accounting_inventory_movements(product_id,movement_date,movement_type,quantity,order_id,unit_cost,total_cost,reference,journal_id,notes) select i.product_id,d,'sale',-i.quantity,o.id,round(p.buy_price_ex_gst,2),i.quantity*round(p.buy_price_ex_gst,2),'Order #'||o.id,jid,i.product_name from public.order_items i join public.products p on p.id=i.product_id where i.order_id=o.id and i.quantity>0 and round(p.buy_price_ex_gst,2)>0;
if (select sum(debit-credit) from public.accounting_journal_lines where journal_id=jid) <> 0 then raise exception 'Unbalanced journal'; end if;
return inv;
end $function$
;
revoke all on function public.post_paid_order_atomic(bigint) from public,anon,authenticated;
grant execute on function public.post_paid_order_atomic(bigint) to service_role;
