alter table public.product_credits add column closed_at timestamptz,add column closed_by uuid,add column email_state text check(email_state in ('queued','simulated','failed')),add column email_at timestamptz;
alter table public.devkc_email_outbox add column credit_id uuid unique references public.product_credits(id);
drop index public.one_pending_product_credit;
create unique index one_pending_product_credit on public.product_credits(invoice_id) where posted_at is null and closed_at is null;
create table public.credit_items(
 credit_id uuid not null references public.product_credits(id),line_id bigint not null references public.accounting_invoice_lines(id),
 qty integer not null check(qty>=0),kind text not null check(kind in ('return','adjustment')),
 cents bigint not null check(cents>0),restock boolean not null,primary key(credit_id,line_id)
);
alter table public.credit_items enable row level security;
revoke all on public.credit_items from public,anon,authenticated;
grant select,insert on public.credit_items to service_role;
insert into public.credit_items select id,line_id,qty,kind,cents,restock from public.product_credits;
create or replace view public.product_credit_lines with(security_invoker=true) as
 SELECT i.id AS invoice_id,
    l.id AS line_id,
    l.description,
    l.sku,
    l.quantity,
    l.product_id,
    round(l.line_total * 100::numeric)::bigint AS original_cents,
    round(l.line_total * 100::numeric)::bigint - COALESCE(h.used, 0::numeric)::bigint AS remaining,
    l.quantity - COALESCE(h.returned, 0::bigint)::numeric AS units,
    l.product_id IS NOT NULL AND i.order_id IS NOT NULL AND (EXISTS ( SELECT
           FROM accounting_inventory_movements m
          WHERE m.order_id = i.order_id AND m.product_id = l.product_id AND m.movement_type = 'sale'::text)) AND NOT (EXISTS ( SELECT
           FROM order_items o
          WHERE o.order_id = i.order_id AND o.product_id = l.product_id AND o.variant_id IS NOT NULL)) AS can_restock
   FROM accounting_invoices i
     JOIN accounting_invoice_lines l ON l.invoice_id = i.id
     LEFT JOIN LATERAL ( SELECT sum(product_credits.cents) AS used,
            sum(product_credits.qty) AS returned
           FROM credit_items product_credits join public.product_credits hdr on hdr.id=product_credits.credit_id and hdr.closed_at is null
          WHERE product_credits.line_id = l.id) h ON true
  WHERE l.line_total > 0::numeric AND l.quantity > 0::numeric AND l.quantity = trunc(l.quantity) AND (i.order_id IS NULL OR l.product_id IS NOT NULL) AND (lower(TRIM(BOTH FROM l.description)) <> ALL (ARRAY['delivery'::text, 'shipping'::text, 'processing fee'::text, 'store pickup'::text, 'freight'::text]));
create or replace view public.product_credit_sources with(security_invoker=true) as
 WITH payments AS (
         SELECT i.id AS invoice_id,
            'order-'::text || o.id AS source,
            'Stripe'::text AS method,
            o.stripe_session_id AS original_ref,
            o.stripe_session_id AS session_id,
            round(o.total * 100::numeric)::bigint AS original_cents
           FROM accounting_invoices i
             JOIN orders o ON o.id = i.order_id
          WHERE o.status = 'paid'::text AND i.payment_method = 'Stripe'::text AND o.total = i.total AND o.stripe_session_id ~~ 'cs_test_%'::text
        UNION ALL
         SELECT i.id,
            'receipt-'::text || p_1.id,
            p_1.payment_method,
            p_1.reference,
            a.session_id,
            round(p_1.amount * 100::numeric)::bigint AS round
           FROM accounting_customer_payments p_1
             JOIN accounting_invoices i ON i.id = p_1.invoice_id
             JOIN accounting_journals j ON j.id = p_1.journal_id AND j.status = 'posted'::text
             LEFT JOIN invoice_checkout_attempts a ON a.invoice_id = i.id AND p_1.payment_method = 'Stripe'::text AND a.intent = p_1.reference AND a.cents::numeric = (p_1.amount * 100::numeric) AND a.session_id ~~ 'cs_test_%'::text AND a.event_id IS NOT NULL
          WHERE i.order_id IS NULL AND ((p_1.payment_method = ANY (ARRAY['Cash'::text, 'Bank Transfer'::text, 'EFT'::text, 'EFTPOS'::text])) OR a.id IS NOT NULL)
        )
 SELECT invoice_id,
    source,
    method,
    original_ref,
    session_id,
    original_cents,
    original_cents - COALESCE(( SELECT sum(x.cents) AS sum
           FROM product_credit_parts x join product_credits hdr on hdr.id=x.credit_id and hdr.closed_at is null
          WHERE x.source = p.source), 0::numeric)::bigint AS available
   FROM payments p;
CREATE OR REPLACE FUNCTION public.reserve_credit_items(p_id uuid, p_invoice bigint,p_items jsonb,p_reason text,p_actor uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare p_cents bigint; p_line bigint; p_kind text; p_qty integer; p_restock boolean; one record; i accounting_invoices; l product_credit_lines; x product_credits; s record; left_to_pay bigint; part bigint;
begin
 select * into strict i from accounting_invoices where id=p_invoice for update;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 or p_actor is null then raise exception 'Invalid credit lines'; end if;
 select sum(cents) into p_cents from jsonb_to_recordset(p_items) as z(cents bigint);
 left_to_pay:=p_cents;
 select * into x from product_credits where id=p_id;
 if found then
   if x.closed_at is not null or x.invoice_id<>p_invoice or x.reason<>trim(p_reason) or
      (select jsonb_agg(to_jsonb(z) order by line_id) from (select line_id,kind,qty,cents,restock from credit_items where credit_id=p_id) z)
      is distinct from (select jsonb_agg(v order by (v->>'line_id')::bigint) from jsonb_array_elements(p_items) v)
    then raise exception 'Request mismatch'; end if;
   return x.id;
 end if;
 if i.status not in ('paid','issued') or i.paid_amount>i.total or i.paid_amount<0
 or (i.status='paid' and i.paid_amount<>i.total)
 or (i.status='issued' and (i.order_id is not null or not exists(select from accounting_journals where id=i.journal_id and status='posted')))
 or exists(select from invoice_checkout_attempts where invoice_id=i.id and active and event_id is null and expires>extract(epoch from now())) or i.total<=0 or p_cents<=0 or length(trim(p_reason)) not between 1 and 300
 or exists(select from product_credits where invoice_id=i.id and posted_at is null and closed_at is null)
 or exists(select from accounting_refund_requests where order_id=i.order_id and accounting is distinct from 'posted' and status not in ('failed','canceled'))
 or exists(select from accounting_stripe_refunds r where r.invoice_id=i.id and not exists
   (select from product_credit_parts p where p.confirmation=r.stripe_refund_id))
 or (select coalesce(sum(original_cents),0) from product_credit_sources where invoice_id=i.id)<>i.paid_amount*100
 then raise exception 'Review original payments and unallocated refunds'; end if;
 if exists(select from accounting_periods where status='closed' and (now() at time zone 'Australia/Melbourne')::date between start_date and end_date) then raise exception 'Accounting period closed'; end if;
 for one in select * from jsonb_to_recordset(p_items) as z(line_id bigint,kind text,qty integer,cents bigint,restock boolean) order by line_id loop
 p_line:=one.line_id; p_qty:=one.qty; p_kind:=one.kind; p_restock:=one.restock;
 select * into strict l from product_credit_lines where invoice_id=i.id and line_id=p_line;
 if l.units<=0 or one.cents>l.remaining or
 (p_kind='adjustment' and (p_qty<>0 or p_restock or one.cents>=l.remaining)) or
 (p_kind='return' and (p_qty<1 or p_qty>l.units or one.cents<>round(l.remaining::numeric*p_qty/l.units) or (p_restock and not l.can_restock)))
 then raise exception 'Invalid product amount or quantity'; end if;
 end loop;
 insert into product_credits(id,invoice_id,line_id,kind,qty,cents,reason,restock,actor)
 values(p_id,i.id,l.line_id,p_kind,p_qty,p_cents,trim(p_reason),exists(select from jsonb_array_elements(p_items) v where (v->>'restock')::boolean),p_actor);
 insert into credit_items(credit_id,line_id,kind,qty,cents,restock)
 select p_id,z.* from jsonb_to_recordset(p_items) as z(line_id bigint,kind text,qty integer,cents bigint,restock boolean);
 if exists(select from credit_items a join accounting_invoice_lines b on b.id=a.line_id where a.credit_id=p_id and a.restock group by b.product_id
 having sum(a.qty)>(select coalesce(sum(case when movement_type='sale' then abs(quantity) else -quantity end),0) from accounting_inventory_movements where product_id=b.product_id and order_id=i.order_id and movement_type in ('sale','return_in'))) then raise exception 'Stock return exceeds sale';end if;
 part:=least(left_to_pay,round((i.total-i.paid_amount)*100)::bigint);
 if part>0 then
   insert into product_credit_parts(credit_id,source,method,original_ref,cents,original_cents)
   values(p_id,'balance-'||i.id,'Invoice balance',i.invoice_number,part,(i.total-i.paid_amount)*100) returning id into x.id;
   left_to_pay:=left_to_pay-part;
   perform confirm_product_credit(x.id,i.invoice_number,p_actor,null,part) where left_to_pay=0;
   if left_to_pay=0 then return p_id; end if;
   update product_credit_parts set confirmation=i.invoice_number,confirmed_by=p_actor,confirmed_at=now() where id=x.id;
 end if;
 for s in select * from product_credit_sources where invoice_id=i.id and available>0 order by (method='Stripe') desc,source loop
   part:=least(left_to_pay,s.available);
   insert into product_credit_parts(credit_id,source,method,original_ref,session_id,cents,original_cents)
   values(p_id,s.source,s.method,s.original_ref,s.session_id,part,s.original_cents);
   left_to_pay:=left_to_pay-part;
   exit when left_to_pay=0;
 end loop;
 if left_to_pay<>0 then raise exception 'Payment balance exceeded'; end if;
 return p_id;
end $function$
;
CREATE OR REPLACE FUNCTION public.confirm_product_credit(p_part uuid, p_reference text, p_actor uuid, p_session text, p_cents bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare item record; reduction numeric; debtor bigint; x product_credits; p product_credit_parts; i accounting_invoices; l accounting_invoice_lines;
 d date:=(now() at time zone 'Australia/Melbourne')::date; j bigint; a numeric; g numeric; cost numeric; ref text;
 ar bigint; tax bigint; bank bigint; inv bigint; cogs bigint; r accounting_stripe_refunds;
begin
 select * into strict x from product_credits where id=(select credit_id from product_credit_parts where id=p_part) for update;
 if x.closed_at is not null then raise exception 'Closed refund';end if;
 select * into strict p from product_credit_parts where id=p_part;
 if p_reference is null or length(trim(p_reference)) not between 1 and 150 or p_cents is distinct from p.cents
 or (p.method='Stripe' and (p_session is distinct from p.session_id or p_session is null or p_reference !~ '^re_[a-zA-Z0-9]+$'))
 or (p.method<>'Stripe' and (p_session is not null or p_actor is null))
 then raise exception 'Original payment mismatch'; end if;
 if p.confirmation is not null then
   if p.confirmation<>trim(p_reference) then raise exception 'Already confirmed'; end if;
   return x.posted_at is not null;
 end if;
 update product_credit_parts set confirmation=trim(p_reference),confirmed_by=p_actor,confirmed_at=now() where id=p.id;
 if exists(select from product_credit_parts where credit_id=x.id and confirmation is null) then return false; end if;
 select * into strict i from accounting_invoices where id=x.invoice_id for update;
 select * into strict l from accounting_invoice_lines where id=x.line_id;
 select coalesce(sum(cents),0)/100.0 into reduction from product_credit_parts where credit_id=x.id and method='Invoice balance';
 if i.status not in ('issued','paid') or reduction>i.total-i.paid_amount then raise exception 'Invoice changed'; end if;
 lock table accounting_periods in share mode;
 if exists(select from accounting_periods where status='closed' and d between start_date and end_date) then raise exception 'Accounting period closed'; end if;
 ref:='CN-'||x.number;
 a:=x.cents/100.0;
 if i.order_id is not null then
   select * into strict r from post_verified_stripe_refund(i.order_id,p_reference,a,d);
   j:=r.journal_id; g:=r.gst_amount;
 else
   select round((i.gst_amount+coalesce(sum(round(gst*offset_cents/cents,2)),0))*(coalesce(sum(cents),0)+x.cents)/
     (i.total*100+coalesce(sum(offset_cents),0)),2)-coalesce(sum(gst),0) into g
     from (select c.*,b.offset_cents,b.offset_cents>0 has_balance from product_credits c
      cross join lateral(select sum(z.cents) offset_cents from product_credit_parts z where z.credit_id=c.id and z.method='Invoice balance') b
      where c.invoice_id=i.id and c.posted_at is not null) past;
   select id into strict debtor from accounting_accounts where active and system_key='accounts_receivable';
   select id into strict ar from accounting_accounts where active and system_key='sales_revenue';
   select id into strict tax from accounting_accounts where active and system_key='gst_collected';
   select id into strict bank from accounting_accounts where active and system_key='bank';
   insert into accounting_journals(journal_date,reference,description,source_type,source_id,status,posted_at,posted_by)
   values(d,ref,'Credit against '||i.invoice_number,'product_credit',x.id::text,'posted',now(),x.actor) returning id into j;
   insert into accounting_journal_lines(journal_id,account_id,description,debit,credit,sort_order)
   select j,k,label,dr,cr,pos from (values(ar,'Sales credit',a-g,0::numeric,0),(tax,'GST credit',g,0,1),(bank,'Refund via original receipts',0,a-reduction,2),(debtor,'Invoice balance credit',0,reduction,5)) v(k,label,dr,cr,pos) where dr+cr>0;
 end if;
 for item in select * from credit_items where credit_id=x.id and restock order by line_id loop
   select * into strict l from accounting_invoice_lines where id=item.line_id;
   select sum(abs(quantity)*unit_cost)/sum(abs(quantity)) into strict cost from accounting_inventory_movements
    where order_id=i.order_id and product_id=l.product_id and movement_type='sale'
    having sum(abs(quantity))>=item.qty+coalesce((select sum(quantity) from accounting_inventory_movements where order_id=i.order_id and product_id=l.product_id and movement_type='return_in'),0);
   update products set stock=coalesce(stock,0)+item.qty where id=l.product_id;
   if not found then raise exception 'Missing stock item'; end if;
   insert into accounting_inventory_movements(product_id,order_id,movement_type,quantity,unit_cost,total_cost,reference,journal_id,movement_date)
    values(l.product_id,i.order_id,'return_in',item.qty,cost,round(cost*item.qty,2),ref,j,d);
   if cost>0 then
     select id into strict inv from accounting_accounts where active and system_key='inventory';
     select id into strict cogs from accounting_accounts where active and code='5000';
     insert into accounting_journal_lines(journal_id,account_id,description,debit,credit,sort_order)
     values(j,inv,ref||' stock returned',round(cost*item.qty,2),0,3),(j,cogs,ref||' cost reversal',0,round(cost*item.qty,2),4);
   end if;
 end loop;
 update product_credits set email_state='queued',posted_at=now(),journal_id=j,gst=g where id=x.id;
 if reduction>0 then
   update accounting_invoices set total=total-reduction, gst_amount=gst_amount-round(g*reduction/a,2),
    subtotal=subtotal-reduction+round(g*reduction/a,2),status=case when total-reduction=paid_amount then 'paid' else 'issued' end,
    updated_at=now() where id=i.id;
 end if;
 return true;
end $function$
;
create or replace function public.reserve_product_credit(p_id uuid, p_invoice bigint, p_line bigint, p_kind text, p_qty integer, p_cents bigint, p_reason text, p_restock boolean, p_actor uuid) returns uuid language sql set search_path=public,pg_temp as $$
select reserve_credit_items(p_id,p_invoice,jsonb_build_array(jsonb_build_object('line_id',p_line,'kind',p_kind,'qty',p_qty,'cents',p_cents,'restock',p_restock)),p_reason,p_actor)
$$;
create function public.close_failed_credit(p_id uuid,p_actor uuid) returns boolean language plpgsql set search_path=public,pg_temp as $$
begin
 perform 1 from product_credits where id=p_id and posted_at is null and closed_at is null for update;
 if not found or p_actor is null then raise exception 'Credit unavailable';end if;
 perform 1 from product_credit_parts where credit_id=p_id for update;
 if not exists(select from product_credit_parts where credit_id=p_id and method='Stripe')
 or exists(select from product_credit_parts where credit_id=p_id and method<>'Invoice balance' and
 (confirmation is not null or method='Stripe' and (stripe_reference is null or coalesce(stripe_state,'') not in ('failed','canceled'))))
 then raise exception 'Payment outcome unresolved';end if;
 update product_credits set closed_at=now(),closed_by=p_actor where id=p_id;
 return true;
end $$;
revoke all on function public.reserve_credit_items(uuid,bigint,jsonb,text,uuid),public.close_failed_credit(uuid,uuid) from public,anon,authenticated;
grant execute on function public.reserve_credit_items(uuid,bigint,jsonb,text,uuid),public.close_failed_credit(uuid,uuid) to service_role;
CREATE OR REPLACE FUNCTION public.guard_pending_balance_credit()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
 if exists(select from product_credits c join product_credit_parts p on p.credit_id=c.id where c.invoice_id=old.id and c.posted_at is null and c.closed_at is null and p.method='Invoice balance') then raise exception 'Complete pending invoice credit first'; end if;
 return new;
end $function$
;
