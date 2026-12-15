begin;
set local role service_role;
do $$
declare u uuid:=(select id from admin_users where role='superadmin' limit 1); k uuid:=gen_random_uuid(); a bigint; b bigint; o bigint; j bigint; x uuid; t int;
begin
select stock into t from products where id=105;
insert into orders(stripe_session_id,total,status) values('cs_test_product_credit_test',20,'paid') returning id into o;
insert into accounting_invoices(order_id,customer_name,invoice_date,status,total,subtotal,gst_amount,paid_amount,payment_method)
 values(o,'QA',current_date,'paid',20,18.18,1.82,20,'Stripe') returning id into a;
insert into accounting_invoice_lines(invoice_id,product_id,description,quantity,unit_price,line_total,gst_amount) values(a,105,'QA',2,10,20,1.82) returning id into b;
insert into accounting_inventory_movements(product_id,order_id,movement_type,quantity,unit_cost,total_cost,movement_date) values(105,o,'sale',-2,2,4,current_date);
perform reserve_product_credit(k,a,b,'adjustment',0,200,'Price match',false,u);
select id into x from product_credit_parts where credit_id=k;
perform confirm_product_credit(x,'re_testOne',null,'cs_test_product_credit_test',200);
perform confirm_product_credit(x,'re_testOne',null,'cs_test_product_credit_test',200);
if (select stock from products where id=105)<>t then raise exception 'Adjustment changed stock';end if;
k:=gen_random_uuid();
perform reserve_product_credit(k,a,b,'return',1,900,'Return',true,u);
select id into x from product_credit_parts where credit_id=k;
perform confirm_product_credit(x,'re_testTwo',null,'cs_test_product_credit_test',900);
perform confirm_product_credit(x,'re_testTwo',null,'cs_test_product_credit_test',900);
if (select stock from products where id=105)<>t+1 or (select remaining from product_credit_lines where line_id=b)<>900 then raise exception 'Return mismatch';end if;
begin
perform reserve_product_credit(gen_random_uuid(),a,b,'adjustment',0,901,'Over',false,u);
raise exception 'accepted';
exception when others then if sqlerrm<>'Invalid product amount or quantity' then raise; end if; end;
insert into accounting_invoices(customer_name,invoice_date,status,total,subtotal,gst_amount,paid_amount) values('QA',current_date,'paid',20,18.18,1.82,20) returning id into a;
insert into accounting_invoice_lines(invoice_id,description,quantity,unit_price,line_total,gst_amount) values(a,'QA',1,20,20,1.82) returning id into b;
insert into accounting_journals(journal_date,description,status) values(current_date,'QA receipt','posted') returning id into j;
insert into accounting_customer_payments(invoice_id,amount,payment_method,journal_id) values(a,8,'Bank Transfer',j),(a,12,'Cash',j);
k:=gen_random_uuid();
perform reserve_product_credit(k,a,b,'adjustment',0,1200,'Discount',false,u);
if (select count(*) from product_credit_parts where credit_id=k)<>2 then raise exception 'Split failed'; end if;
for x in select id from product_credit_parts where credit_id=k loop
 perform confirm_product_credit(x,'QA receipt',u,null,(select cents from product_credit_parts where id=x));
end loop;
if exists(select from product_credits c left join accounting_journal_lines l on l.journal_id=c.journal_id where actor=u group by c.id having sum(debit)<>sum(credit) or sum(debit) is null) then raise exception 'Unbalanced';end if;
end $$;
select count(*) posted,sum(cents) cents,sum(gst) gst from product_credits where posted_at is not null;
rollback;