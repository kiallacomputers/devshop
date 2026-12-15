-- DevKC only. All automated correspondence stays in the sandbox outbox.
create table public.kc_plans (
 id uuid primary key, customer text not null check(length(trim(customer)) between 1 and 160),
 email text not null check(length(email)<=254 and email ~ '^[^@[:space:],;]+@[^@[:space:],;]+[.][^@[:space:],;]+$'),
 service text not null check(length(trim(service)) between 1 and 250),
 cents integer not null check(cents between 1 and 99999999),
 months int not null check(months in (1,3,12)), anchor date not null, due date not null,
 enabled boolean not null default true, last_invoice bigint references public.accounting_invoices,
 created_by uuid not null, created_at timestamptz not null default now()
);
create table public.kc_automation_log (
 event_key text primary key, kind text not null, reference text not null, detail text not null,
 actor uuid, created_at timestamptz not null default now()
);
create table public.kc_supplier_rules (
 supplier bigint primary key references public.accounting_suppliers, enabled boolean not null,
 changed_by uuid not null, changed_at timestamptz not null default now()
);
create table public.kc_monthly (
 period date primary key, figures jsonb not null, generated_at timestamptz not null default now()
);
create table public.kc_quote_holds (qid text primary key, paused boolean not null);
alter table public.kc_plans enable row level security;
revoke all on public.kc_plans from anon,authenticated,public;
grant select,insert,update on public.kc_plans to service_role;
alter table public.kc_automation_log enable row level security;
revoke all on public.kc_automation_log from anon,authenticated,public;
grant select,insert,update on public.kc_automation_log to service_role;
alter table public.kc_supplier_rules enable row level security;
revoke all on public.kc_supplier_rules from anon,authenticated,public;
grant select,insert,update on public.kc_supplier_rules to service_role;
alter table public.kc_monthly enable row level security;
revoke all on public.kc_monthly from anon,authenticated,public;
grant select,insert,update on public.kc_monthly to service_role;
alter table public.kc_quote_holds enable row level security;
revoke all on public.kc_quote_holds from anon,authenticated,public;
grant select,insert,update on public.kc_quote_holds to service_role;

create view public.kc_quotes with (security_invoker=true) as
with q as (
 select 'M'||m.id qid, m.quote_number::text ref, m.status, m.sent_at, m.expires_at expiry,
 (m.expires_at+1)::timestamp at time zone 'Australia/Sydney' deadline, s.full_name customer,s.email
 from public.manual_quotes m join public.sales_customers s on s.id=m.customer_id
 where m.status in ('sent','expired') and m.accepted_at is null and m.converted_order_id is null
 and not exists(select from public.accounting_invoices i where i.manual_quote_id=m.id and i.status<>'void')
 union all
 select 'W'||w.id, coalesce(w.quote_number::text,'Web '||w.id),w.status,w.sent_at,
 (w.expires_at at time zone 'Australia/Sydney')::date,w.expires_at,'Online customer',u.email
 from public.customer_quote_requests w left join public.customer_profiles u on u.id=w.user_id
 where w.status='quoted' or (w.status='closed' and exists(select from public.kc_automation_log l where l.kind='Expired' and l.reference='W'||w.id))
), stages as (
 select q.*,coalesce(h.paused,false) paused,
 case when deadline<=now() and status in ('sent','quoted') then 'Expire'
 when status in ('expired','closed') then 'Expired'
 when h.paused then 'Paused'
 when sent_at is null then 'Unsent'
 when coalesce(email,'') !~ '^[^@[:space:],;]+@[^@[:space:],;]+[.][^@[:space:],;]+$' then 'Check email'
 when deadline is null then 'Set expiry'
 when sent_at<=now()-interval '24 hours' and deadline<=now()+interval '48 hours' then 'Expiry reminder'
 when sent_at<=now()-interval '72 hours' then 'Follow-up'
 else 'Waiting' end stage
 from q left join public.kc_quote_holds h using(qid)
)
select s.*,case when stage in ('Expiry reminder','Follow-up') and exists(
 select from public.kc_automation_log l where l.reference=s.qid and l.kind in ('Expiry reminder','Follow-up')
 and (l.created_at>now()-interval '48 hours' or (l.kind=s.stage and l.created_at>=s.sent_at))) then 'Reminded'
 else stage end action from stages s;

create view public.kc_reorder with (security_invoker=true) as
with open_qty as (
 select l.product_id,sum(greatest(0,l.quantity-l.received_quantity-coalesce(l.cancelled_quantity,0))) qty
 from public.accounting_purchase_order_lines l join public.accounting_purchase_orders po on po.id=l.purchase_order_id
 where po.status in ('draft','awaiting_approval','approved','sent','ordered','part_received') group by 1
), source as (
 select p.id product,p.name,p.stock,s.id supplier,s.name supplier_name,coalesce(a.supplier_sku,p.product_code) sku,
 a.buy_price_ex_gst cost,coalesce(o.qty,0) ordered,ceil(p.target_stock_level-p.stock-coalesce(o.qty,0)) qty,
 count(*) over(partition by p.id) n
 from public.products p join public.accounting_product_suppliers a on a.product_id=p.id and a.is_primary
 join public.accounting_suppliers s on s.id=a.supplier_id and s.active
 left join open_qty o on o.product_id=p.id
 where p.active and not coalesce(p.has_variants,false) and p.stock<=p.reorder_level and p.target_stock_level>p.stock
)
select *,round(cost*qty,2) ex from source where n=1 and qty>0 and cost>0;

create view public.kc_accounts with (security_invoker=true) as
select i.id,i.invoice_number,i.customer_name,i.customer_email,i.invoice_date,i.due_date,i.total,i.paid_amount,
 i.payment_method,i.payment_reference,
 case when i.customer_user_id is not null then 'u:'||i.customer_user_id
 when nullif(trim(i.customer_email),'') is not null then 'e:'||lower(trim(i.customer_email))||'|'||lower(trim(i.customer_name))
 else 'i:'||i.id end account
from public.accounting_invoices i where i.status in ('issued','paid');

create function public.kc_summary(p date) returns jsonb language sql stable set search_path=public,pg_temp as $$
with period as (select date_trunc('month',p)::date a,(date_trunc('month',p)+interval '1 month')::date b),
ledger as (
 select coalesce(sum(l.credit-l.debit) filter(where a.account_type='revenue'),0) revenue,
 coalesce(sum(l.debit-l.credit) filter(where a.account_type='expense'),0) expenses
 from accounting_journals j join accounting_journal_lines l on l.journal_id=j.id
 join accounting_accounts a on a.id=l.account_id cross join period t
 where j.status='posted' and j.journal_date>=t.a and j.journal_date<t.b
)
select jsonb_build_object('revenue',revenue,'expenses',expenses,'profit',revenue-expenses,
 'invoices',count(i.id),'customers',count(distinct i.account),
 'credits',(select coalesce(sum(c.cents),0)/100.0 from product_credits c where c.posted_at>=t.a::timestamp at time zone 'Australia/Sydney' and c.posted_at<t.b::timestamp at time zone 'Australia/Sydney'),
 'orders',(select count(*) from orders o where o.status in ('paid','processing','shipping','delivered') and o.created_at>=t.a::timestamp at time zone 'Australia/Sydney' and o.created_at<t.b::timestamp at time zone 'Australia/Sydney'))
from period t cross join ledger left join kc_accounts i on i.invoice_date>=t.a and i.invoice_date<t.b
group by revenue,expenses,t.a,t.b
$$;

create function public.kc_guard_quote() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.status='accepted' and old.status<>'accepted' then
   if old.status in ('expired','closed','declined') or
    (case when tg_table_name='manual_quotes' then old.expires_at::date < (now() at time zone 'Australia/Sydney')::date
         else old.expires_at::timestamptz<=now() end) then
    raise exception 'Quote expired or closed';
   end if;
 end if;
 return new;
end $$;
create trigger kc_manual_expiry before update of status on public.manual_quotes for each row execute function public.kc_guard_quote();
create trigger kc_online_expiry before update of status on public.customer_quote_requests for each row execute function public.kc_guard_quote();

create function public.kc_draft(s bigint, who uuid, expected text) returns text language plpgsql set search_path=public,pg_temp as $$
declare po accounting_purchase_orders; items jsonb; cost numeric; tax numeric;
begin
 perform pg_advisory_xact_lock(hashtextextended('kc-draft:'||s,0));
 select jsonb_agg(to_jsonb(x) order by product),sum(ex),sum(round(ex*.1,2)) into items,cost,tax from kc_reorder x where supplier=s;
 if items is null then return null; end if;
 if expected is not null and md5(items::text)<>expected then raise exception 'Refresh the supplier preview'; end if;
 insert into accounting_purchase_orders(supplier_id,status,order_date,notes,subtotal,gst_amount,total)
 values(s,'draft',(now() at time zone 'Australia/Sydney')::date,'Generated from stock targets. Review before approval.',cost,tax,cost+tax) returning * into po;
 insert into accounting_purchase_order_lines(purchase_order_id,product_id,description,sku,quantity,unit_cost_ex_gst,gst_amount,line_total,sort_order)
 select po.id,product,name,sku,qty,x.cost,round(ex*.1,2),ex+round(ex*.1,2),row_number() over(order by product)-1
 from jsonb_to_recordset(items) x(product bigint,name text,sku text,qty numeric,cost numeric,ex numeric);
 insert into accounting_purchase_order_activity(purchase_order_id,action,to_status,actor_id,notes)
 values(po.id,'created','draft',who,'Stock replenishment');
 insert into kc_automation_log values('po:'||po.id,'Purchase draft',po.po_number,jsonb_array_length(items)||' products · $'||po.total,who,now());
 return po.po_number;
end $$;

create function public.kc_run(who uuid default null) returns int language plpgsql set search_path=public,pg_temp as $$
declare
 d date:=(now() at time zone 'Australia/Sydney')::date;
 m date:=date_trunc('month',d)::date-interval '1 month';
 r record; k text; n int:=0; inv bigint; next_month date; label text;
begin
 perform pg_advisory_xact_lock(hashtextextended('kc-run',0));
 for r in select qid from kc_quotes where action in ('Expire','Expiry reminder','Follow-up') order by qid loop
  if left(r.qid,1)='M' then
    perform id from manual_quotes where id=substr(r.qid,2)::uuid for update;
  else
    perform id from customer_quote_requests where id=substr(r.qid,2)::bigint for update;
  end if;
  select * into r from kc_quotes q where q.qid=r.qid;
  if not found or r.action not in ('Expire','Expiry reminder','Follow-up') then continue; end if;
  k:=concat_ws(':',r.qid,r.action,extract(epoch from r.sent_at),extract(epoch from r.deadline));
  if r.action='Expire' then
    if left(r.qid,1)='M' then
     update manual_quotes set status='expired',updated_at=now() where id=substr(r.qid,2)::uuid and status='sent';
    else
     update customer_quote_requests set status='closed',updated_at=now() where id=substr(r.qid,2)::bigint and status='quoted';
    end if;
    insert into kc_automation_log values(k,'Expired',r.qid,r.ref,who,now()) on conflict do nothing;
  else
    insert into kc_automation_log values(k,r.action,r.qid,
     'Your quote '||r.ref||' is awaiting review. Please respond by '||to_char(r.expiry,'DD-MM-YYYY')||'.',who,now()) on conflict do nothing;
    if not found then continue; end if;
    insert into devkc_email_outbox(category,recipient_count,attachment_count) values('other',1,0);
  end if;
  n:=n+1;
 end loop;
 for r in select * from kc_plans where enabled and due<=d order by id for update loop
  begin
   k:='plan:'||r.id||':'||r.due;
   inv:=issue_direct_invoice(md5(k)::uuid,r.customer,r.email,jsonb_build_array(jsonb_build_object('description',r.service,'qty',1,'cents',r.cents)));
   select invoice_number into label from accounting_invoices where id=inv;
   insert into kc_automation_log values(k,'Recurring invoice',label,r.service,who,now());
   insert into devkc_email_outbox(category,recipient_count,attachment_count) values('invoice',1,0);
   next_month:=date_trunc('month',r.due)::date+make_interval(months=>r.months);
   while least(next_month+extract(day from r.anchor)::int-1,(next_month+interval '1 month')::date-1)<=d loop next_month:=next_month+make_interval(months=>r.months); end loop;
   update kc_plans set last_invoice=inv,due=least(next_month+extract(day from r.anchor)::int-1,(next_month+interval '1 month')::date-1) where id=r.id;
   n:=n+1;
  exception when others then
   insert into kc_automation_log values('err:'||r.id||':'||d,'Invoice blocked',r.service,left(sqlerrm,150),who,now()) on conflict do nothing;
  end;
 end loop;
 for r in select supplier from kc_supplier_rules where enabled order by supplier for update loop
  begin
    if kc_draft(r.supplier,who,null) is not null then n:=n+1; end if;
  exception when others then
    insert into kc_automation_log values('poerr:'||r.supplier||':'||d,'Draft blocked',r.supplier::text,left(sqlerrm,150),who,now()) on conflict do nothing;
  end;
 end loop;
 insert into kc_monthly(period,figures) values(m,kc_summary(m)) on conflict do nothing;
 if found then
  insert into kc_automation_log values('report:'||m,'Monthly report',to_char(m,'FMMonth YYYY'),'Available in Reports',who,now());
  n:=n+1;
 end if;
 return n;
end $$;

create function public.kc_activity(b jsonb,who uuid) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare op text:=b->>'op'; d date:=(now() at time zone 'Australia/Sydney')::date;
 k text:=b->>'id'; m date; note text:='Saved'; r record; outdata jsonb;
begin
 if who is null then raise exception 'Admin required'; end if;
 if op='statement' then
  return (select jsonb_agg(to_jsonb(i)-'account'||jsonb_build_object(
   'receipts',coalesce((select jsonb_agg(jsonb_build_object('day',p.payment_date,'amount',p.amount,'method',p.payment_method,'ref',p.reference) order by p.payment_date,p.id) from accounting_customer_payments p where p.invoice_id=i.id),'[]'),
   'credits',coalesce((select jsonb_agg(jsonb_build_object('day',(c.posted_at at time zone 'Australia/Sydney')::date,'amount',c.cents/100.0,'ref',c.number,'offset',coalesce((select sum(x.cents)/100.0 from product_credit_parts x where x.credit_id=c.id and x.method='Invoice balance'),0)) order by c.posted_at) from product_credits c where c.invoice_id=i.id and c.posted_at is not null),'[]'))
   order by i.invoice_date,i.id) from kc_accounts i where i.account=k);
 elsif op='report' then
  m:=(b->>'month'||'-01')::date;
  if m is null or m>d or m<date '2000-01-01' then raise exception 'Invalid month'; end if;
  return jsonb_build_object('current',kc_summary(m),'prior',kc_summary((m-interval '1 month')::date),
   'saved',(select to_jsonb(t) from kc_monthly t where period=m));
 elsif op='preview' then
  select jsonb_agg(to_jsonb(x) order by product) into outdata from kc_reorder x where supplier=k::bigint;
  return jsonb_build_object('items',coalesce(outdata,'[]'),'version',md5(outdata::text));
 end if;
 if op<>'load' then perform pg_advisory_xact_lock(hashtextextended('kc-run',0)); end if;
 case op
 when 'load' then null;
 when 'run' then note:=kc_run(who)||' actions completed. Check activity for any blocked items.';
 when 'plan' then
  if (b->>'due')::date<d then raise exception 'Choose today or later'; end if;
  insert into kc_plans(id,customer,email,service,cents,months,anchor,due,created_by)
  values(k::uuid,trim(b->>'customer'),trim(b->>'email'),trim(b->>'service'),(b->>'cents')::int,(b->>'months')::int,(b->>'due')::date,(b->>'due')::date,who)
  on conflict(id) do nothing;
  note:='Schedule saved. Invoices are issued during the next eligible run.';
 when 'billing' then
  update kc_plans set enabled=(b->>'enabled')::boolean where id=k::uuid;
  if not found then raise exception 'Missing schedule'; end if;
 when 'supplier' then
  insert into kc_supplier_rules(supplier,enabled,changed_by) values(k::bigint,(b->>'enabled')::boolean,who)
   on conflict(supplier) do update set enabled=excluded.enabled,changed_by=who,changed_at=now();
 when 'draft' then
  note:=kc_draft(k::bigint,who,coalesce(b->>'version',''));
  if note is null then raise exception 'Nothing to order'; end if;
  note:=note||' saved as draft for approval.';
 when 'hold' then
  insert into kc_quote_holds values(k,(b->>'paused')::boolean) on conflict(qid) do update set paused=excluded.paused;
 when 'extend' then
  m:=(b->>'due')::date;
  select * into strict r from kc_quotes where qid=k;
  if m is null or m<=d or m<=r.expiry then raise exception 'Choose a later date'; end if;
  if left(k,1)='M' then
   update manual_quotes set expires_at=m,status='sent',updated_at=now() where id=substr(k,2)::uuid and status=r.status and expires_at is not distinct from r.expiry and accepted_at is null and converted_order_id is null;
  else
   update customer_quote_requests set expires_at=((m+1)::timestamp at time zone 'Australia/Sydney')-interval '1 millisecond',status='quoted',updated_at=now() where id=substr(k,2)::bigint and status=r.status and expires_at is not distinct from r.deadline;
  end if;
  if not found then raise exception 'Quote changed'; end if;
  insert into kc_automation_log values(gen_random_uuid()::text,'Extended',k,r.ref||' to '||to_char(m,'DD-MM-YYYY'),who,now());
  note:='Expiry updated. No message sent.';
 else raise exception 'Invalid operation';
 end case;
 return jsonb_build_object('today',d,'notice',note,
 'quotes',(select jsonb_agg(to_jsonb(q) order by deadline) from kc_quotes q),
 'plans',(select jsonb_agg(to_jsonb(p)||jsonb_build_object('number',i.invoice_number) order by due) from kc_plans p left join accounting_invoices i on i.id=p.last_invoice),
 'accounts',(select jsonb_agg(to_jsonb(a) order by customer_name) from (
  select account,(array_agg(customer_name order by id desc))[1] customer_name,(array_agg(customer_email order by id desc))[1] email,
   sum(total-paid_amount) owing,count(*) invoices from kc_accounts group by account) a),
 'suppliers',(select jsonb_agg(to_jsonb(a) order by name) from (
  select s.id,s.name,coalesce(rules.enabled,false) enabled,count(x.product) products,coalesce(sum(x.ex+round(x.ex*.1,2)),0) total
  from accounting_suppliers s left join kc_supplier_rules rules on rules.supplier=s.id left join kc_reorder x on x.supplier=s.id
  where s.active group by s.id,rules.enabled) a),
 'reports',(select jsonb_agg(period order by period desc) from kc_monthly),
 'history',(select jsonb_agg(to_jsonb(h) order by created_at desc) from (select kind,case when reference ~ '^[MW][0-9a-f-]+$' then '' else reference end reference,detail,created_at from kc_automation_log order by created_at desc limit 80) h));
end $$;
revoke all on public.kc_quotes from public,anon,authenticated;
grant select on public.kc_quotes to service_role;
revoke all on public.kc_reorder from public,anon,authenticated;
grant select on public.kc_reorder to service_role;
revoke all on public.kc_accounts from public,anon,authenticated;
grant select on public.kc_accounts to service_role;
revoke all on function public.kc_summary(date) from public,anon,authenticated;
grant execute on function public.kc_summary(date) to service_role;
revoke all on function public.kc_guard_quote() from public,anon,authenticated;
grant execute on function public.kc_guard_quote() to service_role;
revoke all on function public.kc_draft(bigint,uuid,text) from public,anon,authenticated;
grant execute on function public.kc_draft(bigint,uuid,text) to service_role;
revoke all on function public.kc_run(uuid) from public,anon,authenticated;
grant execute on function public.kc_run(uuid) to service_role;
revoke all on function public.kc_activity(jsonb,uuid) from public,anon,authenticated;
grant execute on function public.kc_activity(jsonb,uuid) to service_role;
select cron.schedule('devkc-business-daily','0 22,23 * * *',$job$
 select public.kc_run() where extract(hour from now() at time zone 'Australia/Sydney')=9
$job$);