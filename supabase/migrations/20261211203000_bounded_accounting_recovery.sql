create table public.accounting_recovery_attempts(order_id bigint primary key references public.orders(id) on delete cascade, attempts integer not null default 0, last_attempt_at timestamptz, last_error_code text, recovered_at timestamptz);
alter table public.accounting_recovery_attempts enable row level security;
revoke all on public.accounting_recovery_attempts from public,anon,authenticated;
grant select,insert,update on public.accounting_recovery_attempts to service_role;
create function public.retry_unposted_paid_orders() returns jsonb language plpgsql security invoker set search_path='' as $$
declare r record; succeeded integer:=0; failed integer:=0; code text;
begin
if not pg_try_advisory_xact_lock(726418921::bigint) then return jsonb_build_object('busy',true); end if;
for r in select o.id from public.orders o left join public.accounting_recovery_attempts a on a.order_id=o.id where o.status='paid' and o.total>0 and o.created_at<now()-interval '15 minutes' and not exists(select 1 from public.accounting_invoices i where i.order_id=o.id) and coalesce(a.attempts,0)<3 and (a.last_attempt_at is null or a.last_attempt_at<now()-interval '1 hour') order by o.created_at,o.id limit 5 loop
insert into public.accounting_recovery_attempts(order_id,attempts,last_attempt_at) values(r.id,1,now()) on conflict(order_id) do update set attempts=public.accounting_recovery_attempts.attempts+1,last_attempt_at=now();
begin
perform public.post_paid_order_atomic(r.id);
update public.accounting_recovery_attempts set recovered_at=now(),last_error_code=null where order_id=r.id;
succeeded:=succeeded+1;
exception when others then
get stacked diagnostics code=returned_sqlstate;
update public.accounting_recovery_attempts set last_error_code=code where order_id=r.id;
failed:=failed+1;
end;
end loop;
return jsonb_build_object('succeeded',succeeded,'failed',failed);
end $$;
revoke all on function public.retry_unposted_paid_orders() from public,anon,authenticated;
grant execute on function public.retry_unposted_paid_orders() to service_role;