begin;
set local role service_role;
do $$
declare i bigint; t uuid; n bigint;
begin
 select id,public_token into strict i,t from accounting_invoices where public_token is not null and status in ('issued','paid') limit 1;
 select count(*) into n from invoice_activity;
 perform record_invoice_visit(gen_random_uuid());
 if (select count(*) from invoice_activity)<>n then raise exception 'Invalid link recorded'; end if;
 perform record_invoice_visit(t);
 perform record_invoice_visit(t);
 if (select count(*) from invoice_activity where invoice_id=i and kind='view' and occurred_at>now()-interval '30 seconds')<>1 then raise exception 'View count incorrect'; end if;
 if invoice_activity_snapshot(array[i],i)->'summary'->i::text is null then raise exception 'Missing visit'; end if;
end $$;
rollback;