begin;
set local role service_role;
do $$
declare u uuid:=(select id from admin_users where role='superadmin' limit 1); k uuid:=gen_random_uuid(); a bigint; b bigint; j bigint; x uuid;
begin
insert into accounting_journals(journal_date,description,status) values(current_date,'QA receipt','posted') returning id into j;
insert into accounting_invoices(customer_name,invoice_date,status,total,subtotal,gst_amount,paid_amount,journal_id) values('QA',current_date,'issued',22,20,2,0,j) returning id into a;
insert into accounting_invoice_lines(invoice_id,description,quantity,unit_price,line_total,gst_amount) values(a,'QA',1,22,22,2) returning id into b;
perform reserve_product_credit(k,a,b,'adjustment',0,550,'Discount',false,u);
if not exists(select from accounting_invoices where id=a and total=16.50 and paid_amount=0 and gst_amount=1.50) then raise exception 'Balance failed'; end if;
update accounting_invoices set paid_amount=8 where id=a;
insert into accounting_customer_payments(invoice_id,amount,payment_method,journal_id) values(a,8,'Cash',j);
k:=gen_random_uuid();
perform reserve_product_credit(k,a,b,'return',1,1650,'Return',false,u);
select id into strict x from product_credit_parts where credit_id=k and method='Cash' and cents=800;
perform confirm_product_credit(x,'QA receipt',u,null,800);
if not exists(select from accounting_invoices where id=a and total=8 and paid_amount=8 and status='paid') or exists(select from product_credits c join accounting_journal_lines l on l.journal_id=c.journal_id where c.invoice_id=a group by c.id having sum(debit)<>sum(credit)) then raise exception 'Mixed failed'; end if;
end $$;
rollback;