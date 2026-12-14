-- DevKC only. One active card session per invoice.
create table public.invoice_checkout_attempts (
 id uuid primary key default gen_random_uuid(),
 invoice_id bigint not null references public.accounting_invoices(id),
 cents bigint not null check(cents>0),
 expires bigint not null,
 session_id text unique,
 intent text unique,
 event_id text unique,
 active boolean not null default true
);
create unique index invoice_one_checkout on public.invoice_checkout_attempts(invoice_id) where active;
alter table public.invoice_checkout_attempts enable row level security;
revoke all on public.invoice_checkout_attempts from public,anon,authenticated;
grant select,update on public.invoice_checkout_attempts to service_role;

create function public.reserve_invoice_checkout(p_token uuid)
returns public.invoice_checkout_attempts language plpgsql set search_path=public,pg_temp as $$
declare i accounting_invoices; a invoice_checkout_attempts;
begin
 select * into strict i from accounting_invoices where public_token=p_token for update;
 if i.status <> 'issued' or i.total<=i.paid_amount or not exists
 (select from accounting_payment_settings where id=1 and stripe_enabled)
 then raise exception 'Card checkout unavailable'; end if;
 select * into a from invoice_checkout_attempts where invoice_id=i.id and active;
 if found then
   if a.cents<>(i.total-i.paid_amount)*100 then raise exception 'Balance changed'; end if;
   if a.session_id is not null or a.expires>extract(epoch from now()) then return a; end if;
   update invoice_checkout_attempts set active=false where id=a.id;
 end if;
 insert into invoice_checkout_attempts(invoice_id,cents,expires)
 values(i.id,(i.total-i.paid_amount)*100,floor(extract(epoch from now()))+2100) returning * into a;
 return a;
end $$;

create function public.post_invoice_receipt(
 p_invoice bigint,p_cents bigint,p_date date,p_method text,p_reference text,
 p_notes text default null,p_user uuid default null,p_attempt uuid default null,
 p_session text default null,p_event text default null)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare i accounting_invoices; a invoice_checkout_attempts; j bigint; bank bigint; ar bigint;
 pay accounting_customer_payments; amt numeric:=p_cents/100.0;
begin
 select * into strict i from accounting_invoices where id=p_invoice for update;
 if p_attempt is not null then
   select * into strict a from invoice_checkout_attempts where id=p_attempt and invoice_id=i.id
    and cents=p_cents and session_id=p_session for update;
   if a.intent=p_reference then return '{"duplicate":true}'::jsonb; end if;
   if not a.active or p_reference is null or p_event is null then raise exception 'Invalid checkout'; end if;
   update invoice_checkout_attempts set active=false,intent=p_reference,event_id=p_event where id=a.id;
 elsif exists(select from invoice_checkout_attempts where invoice_id=i.id and active and
 (session_id is not null or expires>extract(epoch from now()))) then
   raise exception 'Card checkout pending. Retry after Checkout expires or payment is confirmed.';
 end if;
 if i.status<>'issued' or amt is null or amt<=0 or amt>i.total-i.paid_amount or
 (p_attempt is not null and amt<>i.total-i.paid_amount) then raise exception 'Invalid invoice balance'; end if;
 if exists(select from accounting_periods where status='closed' and p_date between start_date and end_date)
 then raise exception 'Accounting period closed'; end if;
 select id into strict bank from accounting_accounts where system_key='bank' and active;
 select id into strict ar from accounting_accounts where system_key='accounts_receivable' and active;
 insert into accounting_journals(journal_date,reference,description,source_type,source_id,status,posted_at,posted_by)
 values(p_date,coalesce(p_reference,i.invoice_number),'Customer payment - '||i.invoice_number,'customer_payment',i.id::text,'posted',now(),p_user) returning id into j;
 insert into accounting_journal_lines(journal_id,account_id,description,debit,credit,sort_order)
 values(j,bank,p_method,amt,0,0),(j,ar,'Payment against '||i.invoice_number,0,amt,1);
 insert into accounting_customer_payments(invoice_id,payment_date,amount,payment_method,reference,notes,journal_id)
 values(i.id,p_date,amt,p_method,p_reference,p_notes,j) returning * into pay;
 update accounting_invoices set paid_amount=paid_amount+amt,
 status=case when paid_amount+amt=total then 'paid' else 'issued' end,
 payment_method=p_method,payment_reference=coalesce(p_reference,payment_reference),updated_at=now()
 where id=i.id returning * into i;
 return jsonb_build_object('payment',to_jsonb(pay),'invoice',to_jsonb(i),'balance',i.total-i.paid_amount);
end $$;
revoke execute on function public.reserve_invoice_checkout(uuid),public.post_invoice_receipt(bigint,bigint,date,text,text,text,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.reserve_invoice_checkout(uuid),public.post_invoice_receipt(bigint,bigint,date,text,text,text,uuid,uuid,text,text) to service_role;
