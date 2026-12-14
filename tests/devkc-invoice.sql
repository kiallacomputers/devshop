begin;
set local role service_role;
do $$
declare t uuid:=gen_random_uuid(); inv bigint; a invoice_checkout_attempts; r jsonb; n int;
begin
insert into accounting_invoices(public_token,status,total,subtotal) values(t,'issued',10,10) returning id into inv;
perform post_invoice_receipt(inv,250,current_date,'EFT',null);
update accounting_payment_settings set stripe_enabled=false where id=1;
begin
 perform reserve_invoice_checkout(t);
 raise exception 'disabled checkout accepted';
exception when raise_exception then if sqlerrm <> 'Card checkout unavailable' then raise; end if; end;
update accounting_payment_settings set stripe_enabled=true where id=1;
a:=reserve_invoice_checkout(t);
assert a.cents=750 and (reserve_invoice_checkout(t)).id=a.id;
update invoice_checkout_attempts set session_id='cs_test_qa' where id=a.id;
begin
perform post_invoice_receipt(inv,749,current_date,'Stripe','pi_qa',null,null,a.id,'cs_test_qa','evt_qa');
raise exception 'accepted mismatch';
exception when no_data_found then null; end;
begin
 perform post_invoice_receipt(inv,750,current_date,'Stripe','pi_qa',null,null,a.id,'cs_test_qa','evt_qa');
 raise exception 'simulated rollback';
exception when raise_exception then if sqlerrm <> 'simulated rollback' then raise; end if; end;
assert (select paid_amount=2.50 from accounting_invoices where id=inv);
assert (select active from invoice_checkout_attempts where id=a.id);
r:=post_invoice_receipt(inv,750,current_date,'Stripe','pi_qa',null,null,a.id,'cs_test_qa','evt_qa');
assert r->>'balance'='0.00' and r#>>'{invoice,status}'='paid';
assert post_invoice_receipt(inv,750,current_date,'Stripe','pi_qa',null,null,a.id,'cs_test_qa','evt_qa')->>'duplicate'='true';
assert (select count(*)=2 from accounting_customer_payments where invoice_id=inv);
assert (select count(*)=2 and sum(debit)=7.5 and sum(credit)=7.5 from accounting_journal_lines where journal_id=(r#>>'{payment,journal_id}')::bigint);
end $$;
rollback;
