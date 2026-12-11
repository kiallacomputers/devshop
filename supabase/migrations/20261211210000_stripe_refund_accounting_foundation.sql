create table public.accounting_stripe_refunds (
 id bigint generated always as identity primary key,
 stripe_refund_id text not null unique check (stripe_refund_id like 're_%'),
 order_id bigint not null references public.orders(id),
 invoice_id bigint not null references public.accounting_invoices(id),
 amount numeric(14,2) not null check(amount>0),
 gst_amount numeric(14,2) not null check(gst_amount>=0 and gst_amount<=amount),
 refund_date date not null,
 journal_id bigint not null unique references public.accounting_journals(id),
 created_at timestamptz not null default now()
);
create index accounting_stripe_refunds_order_idx on public.accounting_stripe_refunds(order_id);
alter table public.accounting_stripe_refunds enable row level security;
revoke all on public.accounting_stripe_refunds from public,anon,authenticated;
grant select,insert on public.accounting_stripe_refunds to service_role;
create function public.post_verified_stripe_refund(p_order_id bigint,p_refund_id text,p_amount numeric,p_date date) returns public.accounting_stripe_refunds language plpgsql security invoker set search_path='' as $$
declare o public.orders%rowtype; inv public.accounting_invoices%rowtype; r public.accounting_stripe_refunds%rowtype; prior numeric; prior_gst numeric; g numeric; jid bigint; bank bigint; sales bigint; gst bigint;
begin
if p_refund_id is null or p_refund_id not like 're_%' or p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) or p_date is null then raise exception 'Invalid refund'; end if;
select * into strict o from public.orders where id=p_order_id for update;
select * into r from public.accounting_stripe_refunds where stripe_refund_id=p_refund_id;
if found then if r.order_id<>p_order_id or r.amount<>p_amount then raise exception 'Refund identity mismatch'; end if; return r; end if;
select * into strict inv from public.accounting_invoices where order_id=o.id;
if inv.payment_method<>'Stripe' or inv.status<>'paid' or inv.paid_amount is null or p_date<inv.invoice_date then raise exception 'Invalid original invoice'; end if;
lock table public.accounting_periods in share mode;
if exists(select 1 from public.accounting_periods where status='closed' and p_date between start_date and end_date) then raise exception 'Accounting period closed'; end if;
select coalesce(sum(amount),0),coalesce(sum(gst_amount),0) into prior,prior_gst from public.accounting_stripe_refunds where order_id=o.id;
if prior+p_amount>least(inv.total,inv.paid_amount) then raise exception 'Refund exceeds original payment'; end if;
g:=round(inv.gst_amount*(prior+p_amount)/inv.total,2)-prior_gst;
select id into strict bank from public.accounting_accounts where system_key='bank' and active;
select id into strict sales from public.accounting_accounts where system_key='sales_revenue' and active;
select id into strict gst from public.accounting_accounts where system_key='gst_collected' and active;
insert into public.accounting_journals(journal_date,reference,description,source_type,source_id,status,posted_at) values(p_date,p_refund_id,'Stripe refund for order #'||o.id,'stripe_refund',p_refund_id,'posted',now()) returning id into jid;
insert into public.accounting_journal_lines(journal_id,account_id,description,debit,credit,sort_order) select jid,a,descr,db,cr,n from (values(sales,'Sales refund',p_amount-g,0::numeric,0),(gst,'GST refund',g,0,1),(bank,'Stripe refund',0,p_amount,2)) v(a,descr,db,cr,n) where db>0 or cr>0;
insert into public.accounting_stripe_refunds(stripe_refund_id,order_id,invoice_id,amount,gst_amount,refund_date,journal_id) values(p_refund_id,o.id,inv.id,p_amount,g,p_date,jid) returning * into r;
return r;
end $$;
revoke all on function public.post_verified_stripe_refund(bigint,text,numeric,date) from public,anon,authenticated;
grant execute on function public.post_verified_stripe_refund(bigint,text,numeric,date) to service_role;