create table public.invoice_activity (
 id bigint generated always as identity primary key,
 invoice_id bigint not null references public.accounting_invoices(id) on delete cascade,
 kind text not null check(kind in ('view','historical','sent','simulation')),
 occurred_at timestamptz not null default now()
);
create index invoice_activity_recent on public.invoice_activity(invoice_id,occurred_at desc);
alter table public.invoice_activity enable row level security;
revoke all on public.invoice_activity from public,anon,authenticated;
grant select,insert on public.invoice_activity to service_role;

insert into public.invoice_activity(invoice_id,kind,occurred_at)
 select i.id,'historical',a.created_at from public.site_analytics_events a
 join public.accounting_invoices i on a.path='/invoice/'||i.public_token::text;
update public.site_analytics_events set path='/invoice/redacted',content_slug=null,page_title='Online invoice'
 where path ~* '^/invoice/';
create function public.record_invoice_visit(link uuid) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
declare inv bigint;
begin
 select id into inv from accounting_invoices where public_token=link and status in ('issued','paid') for update;
 if inv is null then return; end if;
 if not exists(select from invoice_activity where invoice_id=inv and kind='view' and occurred_at>clock_timestamp()-interval '30 seconds') then
   insert into invoice_activity(invoice_id,kind) values(inv,'view');
 end if;
end $$;
create function public.invoice_activity_snapshot(ids bigint[], detail bigint) returns jsonb
language sql stable security invoker set search_path=public,pg_temp as $$
 with visits as (
 select invoice_id,count(*) views,min(occurred_at) first_seen,max(occurred_at) last_seen
 from invoice_activity where invoice_id=any(ids) and kind in ('view','historical') group by invoice_id
 ), events as (
 select occurred_at as stamp,case kind when 'sent' then 'Invoice emailed' when 'simulation' then 'Email simulated' when 'historical' then 'Invoice link visited (historical)' else 'Online invoice viewed' end label,null::numeric amount from invoice_activity where invoice_id=detail
 union all select created_at,'Payment received · '||payment_method,amount from accounting_customer_payments where invoice_id=detail
 union all select created_at,'Paid order recorded',paid_amount from accounting_invoices where id=detail and order_id is not null and paid_amount>0 and not exists(select from accounting_customer_payments where invoice_id=detail)
 union all select posted_at,'Credit applied · CN-'||number,cents/100.0 from product_credits where invoice_id=detail and posted_at is not null
 union all select r.created_at,'Stripe refund',r.amount from accounting_stripe_refunds r where r.invoice_id=detail and not exists(select from product_credit_parts p where p.confirmation=r.stripe_refund_id)
 union all select created_at,'Invoice created',null from accounting_invoices where id=detail
 )
 select jsonb_build_object('summary',coalesce((select jsonb_object_agg(invoice_id,to_jsonb(v)) from visits v),'{}'::jsonb),
 'events',coalesce((select jsonb_agg(e order by stamp desc) from (select * from events order by stamp desc limit 50) e),'[]'::jsonb))
$$;
revoke all on function public.record_invoice_visit(uuid),public.invoice_activity_snapshot(bigint[],bigint) from public,anon,authenticated;
grant execute on function public.record_invoice_visit(uuid),public.invoice_activity_snapshot(bigint[],bigint) to service_role;
