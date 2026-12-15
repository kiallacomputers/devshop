-- DevKC only. The existing outbox records delivery metadata and never contacts customers.
create extension if not exists pg_cron;
create table public.invoice_followup(
 invoice_id bigint primary key references public.accounting_invoices on delete cascade,
 paused boolean not null default false, resume_on date, updated_at timestamptz not null default now(), updated_by uuid
);
create table public.invoice_reminders(
 id bigint generated always as identity primary key,
 invoice_id bigint not null references public.accounting_invoices on delete cascade,
 reminder_day date not null, due_date date not null, stage integer not null, balance numeric(14,2) not null check(balance>0),
 message_template text not null, automatic boolean not null, actor uuid, created_at timestamptz not null default now(),
 unique(invoice_id,reminder_day)
);
create unique index invoice_auto_once on public.invoice_reminders(invoice_id,due_date,stage) where automatic;
alter table public.invoice_reminders enable row level security;
alter table public.invoice_followup enable row level security;
revoke all on public.invoice_reminders,public.invoice_followup from public,anon,authenticated;
grant select,insert on public.invoice_reminders to service_role;
grant select,insert,update on public.invoice_followup to service_role;
create view public.invoice_followup_queue with(security_invoker=true) as
with open as (
 select i.id,i.invoice_number,i.customer_name,i.customer_email,i.customer_user_id,i.invoice_date,i.due_date,
 i.total,i.paid_amount,round(i.total-i.paid_amount,2) balance,
 (now() at time zone 'Australia/Sydney')::date as today,coalesce(f.paused,false) paused,f.resume_on,
 exists(select from product_credits c where c.invoice_id=i.id and c.posted_at is null and c.closed_at is null) pending_credit,
 (select max(r.reminder_day) from invoice_reminders r where r.invoice_id=i.id) last_reminder,
 (select count(*) from invoice_reminders r where r.invoice_id=i.id) reminder_count
 from accounting_invoices i left join invoice_followup f on f.invoice_id=i.id
 where i.status='issued' and i.total>i.paid_amount
), eligible as (
 select *,today-due_date days_late,
 case when pending_credit then 'Credit pending' when paused then 'Paused' when resume_on>today then 'Snoozed'
 when due_date is null then 'No due date'
 when coalesce(trim(customer_email),'') !~ '^[^@[:space:],;]+@[^@[:space:],;]+[.][^@[:space:],;]+$' then 'Check email'
 when last_reminder=today then 'Reminded today' end hold,
 case when today-due_date>=30 then 30 when today-due_date>=14 then 14 when today-due_date>=7 then 7 when today>due_date then 1 else 0 end stage
 from open
)
select e.*,case when hold is null and stage>0 and (last_reminder is null or last_reminder<=today-3)
 and not exists(select from invoice_reminders h where h.invoice_id=e.id and h.due_date=e.due_date and h.stage>=e.stage) then true else false end ready
 from eligible e;
revoke all on public.invoice_followup_queue from public,anon,authenticated;
grant select on public.invoice_followup_queue to service_role;
create function public.devkc_reminder(p_id bigint,p_action text,p_actor uuid default null,p_balance numeric default null,p_due date default null,p_recipient text default null)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare r invoice_followup_queue; link uuid; subject text; body text; rid bigint;
begin
 if p_action is null or p_action not in ('auto','preview','manual','pause','resume','snooze') or (p_action<>'auto' and p_actor is null) then raise exception 'Invalid action'; end if;
 select public_token into link from accounting_invoices where id=p_id and status='issued' and total>paid_amount for update;
 if not found then return jsonb_build_object('skip','Invoice no longer outstanding'); end if;
 select * into strict r from invoice_followup_queue where id=p_id;
 if p_action in ('pause','resume','snooze') then
  insert into invoice_followup(invoice_id,paused,resume_on,updated_by) values(p_id,p_action='pause',case when p_action='snooze' then r.today+7 end,p_actor)
  on conflict(invoice_id) do update set paused=excluded.paused,resume_on=excluded.resume_on,updated_by=p_actor,updated_at=now();
  return jsonb_build_object('updated',true);
 end if;
 if r.hold is not null then return jsonb_build_object('skip',r.hold);end if;
 if p_action='auto' and not r.ready then return jsonb_build_object('skip','Not scheduled');end if;
 if p_action='manual' and (r.customer_email is distinct from p_recipient or r.balance is distinct from p_balance or r.due_date is distinct from p_due) then return jsonb_build_object('skip','Invoice changed. Preview again.');end if;
 subject:='Payment reminder for '||r.invoice_number;
 body:='Hello '||coalesce(nullif(trim(r.customer_name),''),'there')||E',\n\nInvoice '||r.invoice_number||' has an outstanding balance of $'||to_char(r.balance,'FM999,999,999,990.00')||' AUD. Payment '||
 case when r.days_late>0 then 'was due on ' else 'is due on ' end||to_char(r.due_date,'DD-MM-YYYY')||
 E'.\n\nView your invoice and payment options using the secure link below.\n[Secure invoice link]\n\nIf you have already paid, thank you. Please disregard this reminder.\n\nKialla Computers';
 if p_action='preview' then return jsonb_build_object('subject',subject,'body',body,'balance',r.balance,'due',r.due_date,'recipient',r.customer_email);end if;
 insert into invoice_reminders(invoice_id,reminder_day,due_date,stage,balance,automatic,actor,message_template)
 values(p_id,r.today,r.due_date,r.stage,r.balance,p_action='auto',p_actor,body) on conflict do nothing returning id into rid;
 if rid is null then return jsonb_build_object('skip','Already recorded');end if;
 if link is null then update accounting_invoices set public_token=gen_random_uuid() where id=p_id returning public_token into link;end if;
 insert into devkc_email_outbox(category,recipient_count,attachment_count) values('invoice',1,0);
 return jsonb_build_object('simulated',true);
end $$;
create function public.devkc_daily_reminders() returns integer language plpgsql security invoker set search_path=public,pg_temp as $$
declare k bigint; n int:=0;
begin
 if extract(hour from now() at time zone 'Australia/Sydney')<>9 then return 0;end if;
 for k in select id from invoice_followup_queue where ready order by id loop
  if devkc_reminder(k,'auto')->>'simulated'='true' then n:=n+1;end if;
 end loop;
 return n;
end $$;
revoke all on function public.devkc_reminder(bigint,text,uuid,numeric,date,text),public.devkc_daily_reminders() from public,anon,authenticated;
grant execute on function public.devkc_reminder(bigint,text,uuid,numeric,date,text) to service_role;
select cron.schedule('devkc-invoice-reminders','0 22,23 * * *','select public.devkc_daily_reminders()');
CREATE OR REPLACE FUNCTION public.invoice_activity_snapshot(ids bigint[], detail bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
 with visits as (
 select invoice_id,count(*) views,min(occurred_at) first_seen,max(occurred_at) last_seen
 from invoice_activity where invoice_id=any(ids) and kind in ('view','historical') group by invoice_id
 ), events as (
 select created_at as stamp,case when automatic then 'Automatic reminder simulated' else 'Manual reminder simulated' end label,balance amount from invoice_reminders where invoice_id=detail
 union all
 select occurred_at as stamp,case kind when 'sent' then 'Invoice emailed' when 'simulation' then 'Email simulated' when 'historical' then 'Invoice link visited (historical)' else 'Online invoice viewed' end label,null::numeric amount from invoice_activity where invoice_id=detail
 union all select created_at,'Payment received · '||payment_method,amount from accounting_customer_payments where invoice_id=detail
 union all select created_at,'Paid order recorded',paid_amount from accounting_invoices where id=detail and order_id is not null and paid_amount>0 and not exists(select from accounting_customer_payments where invoice_id=detail)
 union all select posted_at,'Credit applied · CN-'||number,cents/100.0 from product_credits where invoice_id=detail and posted_at is not null
 union all select r.created_at,'Stripe refund',r.amount from accounting_stripe_refunds r where r.invoice_id=detail and not exists(select from product_credit_parts p where p.confirmation=r.stripe_refund_id)
 union all select created_at,'Invoice created',null from accounting_invoices where id=detail
 )
 select jsonb_build_object('summary',coalesce((select jsonb_object_agg(invoice_id,to_jsonb(v)) from visits v),'{}'::jsonb),
 'events',coalesce((select jsonb_agg(e order by stamp desc) from (select * from events order by stamp desc limit 50) e),'[]'::jsonb))
$function$
;
create unique index bank_one_payment_match on public.accounting_bank_transactions(match_type,match_id)
 where status in ('matched','reconciled') and match_type in ('customer_payment','supplier_payment');
create function public.match_imported_payments(bank bigint,ids bigint[]) returns integer
language plpgsql security invoker set search_path=public,pg_temp as $$
declare n int;
begin
 perform pg_advisory_xact_lock(bank);
 with payments as (
  select 'customer_payment' kind,id,amount,reference,payment_date,journal_id,null::bigint bank_id
   from accounting_customer_payments where lower(coalesce(payment_method,'')) not in ('cash','stripe')
  union all
  select 'supplier_payment',id,-amount,reference,payment_date,journal_id,bank_account_id
   from accounting_supplier_payments where lower(coalesce(payment_method,'')) not in ('cash','stripe')
 ), candidates as (
  select t.id,p.kind,p.id payment,p.journal_id,
   count(*) over(partition by t.id) choices,count(*) over(partition by p.kind,p.id) uses
  from accounting_bank_transactions t join accounting_bank_accounts b on b.id=t.bank_account_id and b.active
  join payments p on t.amount=p.amount and upper(trim(t.reference))=upper(trim(p.reference))
    and abs(t.transaction_date-p.payment_date)<=3 and (p.bank_id is null or p.bank_id=b.id)
  join accounting_journals j on j.id=p.journal_id and j.status='posted'
  where t.bank_account_id=bank and t.status='unmatched' and t.journal_id is null and length(trim(t.reference))>=6
   and exists(select from accounting_journal_lines l where l.journal_id=j.id and l.account_id=b.accounting_account_id and l.debit-l.credit=t.amount)
   and not exists(select from accounting_bank_transactions z where z.status in ('matched','reconciled') and z.journal_id=j.id)
 )
 update accounting_bank_transactions t set status='matched',match_type=c.kind,match_id=c.payment,journal_id=c.journal_id
 from candidates c where c.id=t.id and c.id=any(ids) and c.choices=1 and c.uses=1 and t.status='unmatched';
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function public.match_imported_payments(bigint,bigint[]) from public,anon,authenticated;
grant execute on function public.match_imported_payments(bigint,bigint[]) to service_role;
