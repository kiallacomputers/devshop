begin;
set local role service_role;
do $$
declare u uuid:=(select id from admin_users where role='superadmin' limit 1); k uuid:=gen_random_uuid(); a bigint; b bigint; o bigint; j bigint; x uuid; t int; t2 int; b2 bigint; items jsonb;
begin
select stock into t from products where id=105;
insert into orders(stripe_session_id,total,status) values('cs_test_product_credit_test',40,'paid') returning id into o;
insert into accounting_invoices(order_id,customer_name,invoice_date,status,total,subtotal,gst_amount,paid_amount,payment_method)
 values(o,'QA',current_date,'paid',40,36.36,3.64,40,'Stripe') returning id into a;
insert into accounting_invoice_lines(invoice_id,product_id,description,quantity,unit_price,line_total,gst_amount) values(a,105,'QA',2,10,20,1.82) returning id into b;
insert into accounting_inventory_movements(product_id,order_id,movement_type,quantity,unit_cost,total_cost,movement_date) values(105,o,'sale',-2,2,4,current_date);
select stock into strict t2 from products where id=375;
insert into accounting_invoice_lines(invoice_id,product_id,description,quantity,unit_price,line_total,gst_amount) values(a,375,'QA second',2,10,20,1.82) returning id into b2;
insert into accounting_inventory_movements(product_id,order_id,movement_type,quantity,unit_cost,total_cost,movement_date) values(375,o,'sale',-2,3,6,current_date);
items:=jsonb_build_array(jsonb_build_object('line_id',b,'kind','return','qty',1,'cents',1000,'restock',true),jsonb_build_object('line_id',b2,'kind','adjustment','qty',0,'cents',250,'restock',false));
perform reserve_credit_items(k,a,items,'partial',u);
perform reserve_credit_items(k,a,items,'partial',u);
select id into strict x from product_credit_parts where credit_id=k and cents=1250;
begin
 perform close_failed_credit(k,u);
 raise exception 'Unsafe close';
exception when others then if sqlerrm<>'Payment outcome unresolved' then raise; end if;end;
update product_credit_parts set stripe_state='failed',stripe_reference='re_mockFailed' where id=x;
perform close_failed_credit(k,u);
if (select remaining from product_credit_lines where line_id=b)<>2000 or (select available from product_credit_sources where invoice_id=a)<>4000 then raise exception 'Reservation not released';end if;
k:=gen_random_uuid();
perform reserve_credit_items(k,a,items,'partial',u);
select id into strict x from product_credit_parts where credit_id=k and cents=1250;
perform confirm_product_credit(x,'re_mockMulti',null,'cs_test_product_credit_test',1250);
perform confirm_product_credit(x,'re_mockMulti',null,'cs_test_product_credit_test',1250);
if (select stock from products where id=105)<>t+1 or (select stock from products where id=375)<>t2 or (select remaining from product_credit_lines where line_id=b2)<>1750 then raise exception 'Incorrect partial stock';end if;
if not exists(select from product_credits where id=k and email_state='queued' and posted_at is not null and gst=1.14) then raise exception 'Mail or GST failed';end if;
k:=gen_random_uuid();
items:=jsonb_build_array(items->0,jsonb_build_object('line_id',b2,'kind','return','qty',1,'cents',875,'restock',true));
perform reserve_credit_items(k,a,items,'Two returns',u);
select id into strict x from product_credit_parts where credit_id=k;
perform confirm_product_credit(x,'re_mockTwo',null,'cs_test_product_credit_test',1875);
if (select stock from products where id=105)<>t+2 or (select stock from products where id=375)<>t2+1 or (select count(*) from accounting_inventory_movements where order_id=o and movement_type='return_in')<>3 then raise exception 'Incorrect combined stock';end if;
if exists(select from product_credits c join accounting_journal_lines l on l.journal_id=c.journal_id where c.invoice_id=a group by c.id having sum(debit)<>sum(credit)) then raise exception 'Unbalanced';end if;
end $$;
select 'Combined returns, stock, partial credit, GST, failure recovery, duplicate confirmation and email queue passed' result;
rollback;