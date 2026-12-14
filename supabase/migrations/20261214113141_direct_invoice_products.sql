-- Direct invoices record catalogue references without changing inventory. The request id survives retries of the same issue action.
create or replace function public.issue_direct_invoice(p_key uuid,p_name text,p_email text,p_lines jsonb)
returns bigint language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  d date := (now() at time zone 'Australia/Melbourne')::date;
  inv accounting_invoices%rowtype;
  jid bigint; ar bigint; sales bigint; tax bigint; terms integer;
  total_due numeric; gst numeric;
begin
  if p_key is null or coalesce(length(trim(p_name)),0) not between 1 and 160
    or p_email is null or length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 50 then
    raise exception 'Invalid customer or items';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('direct:'||p_key,0));
  select i.* into inv from accounting_invoices i join accounting_journals j on j.id=i.journal_id
    where j.source_type='direct_invoice' and j.source_id=p_key::text;
  if found then return inv.id; end if;
  if exists(select from jsonb_to_recordset(p_lines) l(description text,qty numeric,cents numeric)
    where coalesce(length(trim(description)),0) not between 1 and 250 or qty is null or cents is null
    or qty not between 1 and 9999 or qty<>trunc(qty) or cents not between 1 and 99999999 or cents<>trunc(cents))
    then raise exception 'Invalid line'; end if;
  select sum(qty*cents)/100,sum(round(qty*cents/11))/100 into total_due,gst
    from jsonb_to_recordset(p_lines) l(qty numeric,cents numeric);
  if total_due>9999999.99 then raise exception 'Invoice too large'; end if;
  perform p.id from products p join jsonb_to_recordset(p_lines) l(product_id bigint)
    on p.id=l.product_id where p.active for share of p;
  if exists(select from jsonb_to_recordset(p_lines) l(product_id bigint)
    where l.product_id is not null and not exists(select from products p where p.id=l.product_id and p.active))
    then raise exception 'Product unavailable'; end if;
  lock table accounting_periods in share mode;
  if exists(select from accounting_periods where status='closed' and d between start_date and end_date)
    then raise exception 'Accounting period closed'; end if;
  select terms_days into strict terms from accounting_payment_settings where id=1;
  select id into strict ar from accounting_accounts where active and system_key='accounts_receivable';
  select id into strict sales from accounting_accounts where active and system_key='sales_revenue';
  select id into strict tax from accounting_accounts where active and system_key='gst_collected';
  insert into accounting_invoices(customer_name,customer_email,invoice_date,due_date,status,subtotal,gst_amount,total,paid_amount)
    values(trim(p_name),trim(p_email),d,d+coalesce(terms,0),'issued',total_due-gst,gst,total_due,0) returning * into inv;
  insert into accounting_invoice_lines(invoice_id,product_id,sku,description,quantity,unit_price,line_total,gst_amount,sort_order)
    select inv.id,p.id,p.product_code,trim(item->>'description'),q,c/100,q*c/100,round(q*c/11)/100,n-1
    from jsonb_array_elements(p_lines) with ordinality t(item,n)
    cross join lateral (select (item->>'qty')::numeric q,(item->>'cents')::numeric c) v
    left join products p on p.id=(item->>'product_id')::bigint;
  insert into accounting_journals(journal_date,reference,description,source_type,source_id,status,posted_at)
    values(d,inv.invoice_number,'Direct invoice '||inv.invoice_number,'direct_invoice',p_key::text,'posted',now()) returning id into jid;
  insert into accounting_journal_lines(journal_id,account_id,description,debit,credit,sort_order)
    select jid,a,label,dr,cr,pos from (values
      (ar,'Accounts receivable',total_due,0::numeric,0),
      (sales,'Sales revenue ex GST',0,total_due-gst,1),
      (tax,'GST collected',0,gst,2)) v(a,label,dr,cr,pos) where dr+cr>0;
  update accounting_invoices set journal_id=jid where id=inv.id;
  return inv.id;
end $$;
revoke all on function public.issue_direct_invoice(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.issue_direct_invoice(uuid,text,text,jsonb) to service_role;
