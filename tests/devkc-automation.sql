-- DevKC only. Rollback retains sequence gaps. Requires a stocked catalogue with reorder candidates.
begin;
set local role service_role;
do $test$
declare
 u uuid:=gen_random_uuid(); d date:=(now() at time zone 'Australia/Sydney')::date;
 q uuid; customer uuid; billing jsonb; bill bigint; s bigint; v jsonb; account_key text;
begin
 update kc_plans set enabled=false;
 update kc_supplier_rules set enabled=false;
 insert into sales_customers(full_name,email) values('Automation QA','qa@example.invalid') returning id into customer;
 insert into manual_quotes(customer_id,status,issue_date,expires_at,sent_at)
 values(customer,'sent',d-10,d-1,now()-interval '10 days') returning id into q;
 begin
  update manual_quotes set status='accepted' where id=q;
  raise exception 'Accepted expired quote';
 exception when raise_exception then if sqlerrm<>'Quote expired or closed' then raise; end if; end;
 perform kc_run(u);
 if not exists(select from manual_quotes where id=q and status='expired') then raise exception 'Expiry'; end if;
 perform kc_activity(jsonb_build_object('op','extend','id','M'||q,'due',d+10),u);
 perform kc_activity(jsonb_build_object('op','hold','id','M'||q,'paused',true),u);
 if not exists(select from kc_quotes where qid='M'||q and action='Paused') then raise exception 'Hold';end if;
 perform kc_activity(jsonb_build_object('op','hold','id','M'||q,'paused',false),u);
 billing:=jsonb_build_object('op','plan','id',u,'customer','QA','email','qa@example.invalid','service','Managed service','months',1,'cents',11000,'due',d);
 perform kc_activity(billing,u); perform kc_activity(billing,u);
 perform kc_activity(jsonb_build_object('op','billing','id',u,'enabled',false),u);
 perform kc_run(u);
 if exists(select from kc_plans where last_invoice is not null and id=u) then raise exception 'Pause';end if;
 if not exists(select from kc_automation_log where kind='Follow-up' and reference='M'||q) then raise exception 'Follow-up'; end if;
 perform kc_activity(jsonb_build_object('op','billing','id',u,'enabled',true),u);
 select supplier into strict s from kc_reorder group by supplier order by count(*) limit 1;
 v:=kc_activity(jsonb_build_object('op','preview','id',s),u);
 perform kc_activity(jsonb_build_object('op','draft','id',s,'version',v->>'version'),u);
 if exists(select from kc_reorder where supplier=s) then raise exception 'Duplicate order risk';end if;
 if kc_run(u)<>1 then raise exception 'Missing invoice';end if;
 if kc_run(u)<>0 then raise exception 'Duplicate run';end if;
 select last_invoice into strict bill from kc_plans where id=u and due>d;
 if not exists(select from accounting_invoices i where i.id=bill and total=110 and gst_amount=10 and due_date=d+(select coalesce(terms_days,0) from accounting_payment_settings where id=1)
 and (select sum(debit-credit) from accounting_journal_lines where journal_id=i.journal_id)=0) then raise exception 'Journal or terms'; end if;
 select account into strict account_key from kc_accounts where id=bill;
 if not exists(select from jsonb_array_elements(kc_activity(jsonb_build_object('op','statement','id',account_key),u)) x where (x->>'id')::bigint=bill and (x->>'total')::numeric=110) then raise exception 'Statement';end if;
 if not exists(select from kc_monthly where period=(date_trunc('month',d)-interval '1 month')::date) then raise exception 'Snapshot';end if;
end $test$;
select 'DevKC automation tests passed' result;
rollback;