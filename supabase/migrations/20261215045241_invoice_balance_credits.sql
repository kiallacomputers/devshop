create or replace function public.reserve_product_credit(p_id uuid,p_invoice bigint,p_line bigint,p_kind text,p_qty integer,p_cents bigint,p_reason text,p_restock boolean,p_actor uuid)
returns uuid language plpgsql security invoker set search_path=public,pg_temp as $$
declare i accounting_invoices; l product_credit_lines; x product_credits; s record; left_to_pay bigint:=p_cents; part bigint;
begin
 select * into strict i from accounting_invoices where id=p_invoice for update;
 select * into x from product_credits where id=p_id;
 if found then
   if (x.invoice_id,x.line_id,x.kind,x.qty,x.cents,x.reason,x.restock) is distinct from
     (p_invoice,p_line,p_kind,p_qty,p_cents,trim(p_reason),p_restock) then raise exception 'Request mismatch'; end if;
   return x.id;
 end if;
 if i.status not in ('paid','issued') or i.paid_amount>i.total or i.paid_amount<0
 or (i.status='paid' and i.paid_amount<>i.total)
 or (i.status='issued' and (i.order_id is not null or not exists(select from accounting_journals where id=i.journal_id and status='posted')))
 or exists(select from invoice_checkout_attempts where invoice_id=i.id and active and event_id is null and expires>extract(epoch from now())) or i.total<=0 or p_cents<=0 or length(trim(p_reason)) not between 1 and 300
 or exists(select from product_credits where invoice_id=i.id and posted_at is null)
 or exists(select from accounting_refund_requests where order_id=i.order_id and accounting is distinct from 'posted' and status not in ('failed','canceled'))
 or exists(select from accounting_stripe_refunds r where r.invoice_id=i.id and not exists
   (select from product_credit_parts p where p.confirmation=r.stripe_refund_id))
 or (select coalesce(sum(original_cents),0) from product_credit_sources where invoice_id=i.id)<>i.paid_amount*100
 then raise exception 'Review original payments and unallocated refunds'; end if;
 if exists(select from accounting_periods where status='closed' and (now() at time zone 'Australia/Melbourne')::date between start_date and end_date) then raise exception 'Accounting period closed'; end if;
 select * into strict l from product_credit_lines where invoice_id=i.id and line_id=p_line;
 if l.units<=0 or p_cents>l.remaining or
 (p_kind='adjustment' and (p_qty<>0 or p_restock or p_cents>=l.remaining)) or
 (p_kind='return' and (p_qty<1 or p_qty>l.units or p_cents<>round(l.remaining::numeric*p_qty/l.units) or (p_restock and not l.can_restock)))
 then raise exception 'Invalid product amount or quantity'; end if;
 insert into product_credits(id,invoice_id,line_id,kind,qty,cents,reason,restock,actor)
 values(p_id,i.id,l.line_id,p_kind,p_qty,p_cents,trim(p_reason),p_restock,p_actor);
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
end $$;
create or replace function public.confirm_product_credit(p_part uuid,p_reference text,p_actor uuid,p_session text,p_cents bigint)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare reduction numeric; debtor bigint; x product_credits; p product_credit_parts; i accounting_invoices; l accounting_invoice_lines;
 d date:=(now() at time zone 'Australia/Melbourne')::date; j bigint; a numeric; g numeric; cost numeric; ref text;
 ar bigint; tax bigint; bank bigint; inv bigint; cogs bigint; r accounting_stripe_refunds;
begin
 select * into strict x from product_credits where id=(select credit_id from product_credit_parts where id=p_part) for update;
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
 if x.restock then
   select sum(abs(quantity)*unit_cost)/sum(abs(quantity)) into strict cost from accounting_inventory_movements
    where order_id=i.order_id and product_id=l.product_id and movement_type='sale'
    having sum(abs(quantity))>=x.qty+coalesce((select sum(quantity) from accounting_inventory_movements where order_id=i.order_id and product_id=l.product_id and movement_type='return_in'),0);
   update products set stock=coalesce(stock,0)+x.qty where id=l.product_id;
   if not found then raise exception 'Missing stock item'; end if;
   insert into accounting_inventory_movements(product_id,order_id,movement_type,quantity,unit_cost,total_cost,reference,journal_id,movement_date)
    values(l.product_id,i.order_id,'return_in',x.qty,cost,round(cost*x.qty,2),ref,j,d);
   if cost>0 then
     select id into strict inv from accounting_accounts where active and system_key='inventory';
     select id into strict cogs from accounting_accounts where active and code='5000';
     insert into accounting_journal_lines(journal_id,account_id,description,debit,credit,sort_order)
     values(j,inv,ref||' stock returned',round(cost*x.qty,2),0,3),(j,cogs,ref||' cost reversal',0,round(cost*x.qty,2),4);
   end if;
 end if;
 update product_credits set posted_at=now(),journal_id=j,gst=g where id=x.id;
 if reduction>0 then
   update accounting_invoices set total=total-reduction, gst_amount=gst_amount-round(g*reduction/a,2),
    subtotal=subtotal-reduction+round(g*reduction/a,2),status=case when total-reduction=paid_amount then 'paid' else 'issued' end,
    updated_at=now() where id=i.id;
 end if;
 return true;
end $$;

create function public.guard_pending_balance_credit() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if exists(select from product_credits c join product_credit_parts p on p.credit_id=c.id where c.invoice_id=old.id and c.posted_at is null and p.method='Invoice balance') then raise exception 'Complete pending invoice credit first'; end if;
 return new;
end $$;
create trigger pending_balance_credit before update of paid_amount,total,status on public.accounting_invoices for each row execute function public.guard_pending_balance_credit();
