create table public.accounting_refund_notification_queue(refund_id bigint primary key references public.accounting_stripe_refunds(id),created_at timestamptz not null default now(),status text not null default 'simulated' check(status='simulated'));
alter table public.accounting_refund_notification_queue enable row level security;
revoke all on public.accounting_refund_notification_queue from public,anon,authenticated;
grant select,insert on public.accounting_refund_notification_queue to service_role;
create function public.queue_sandbox_refund_notification() returns trigger language plpgsql security invoker set search_path='' as $$ begin insert into public.accounting_refund_notification_queue(refund_id) values(new.id) on conflict do nothing; return new; end $$;
revoke all on function public.queue_sandbox_refund_notification() from public,anon,authenticated;
grant execute on function public.queue_sandbox_refund_notification() to service_role;
create trigger sandbox_refund_notification after insert on public.accounting_stripe_refunds for each row execute function public.queue_sandbox_refund_notification();
insert into public.accounting_refund_notification_queue(refund_id) select id from public.accounting_stripe_refunds on conflict do nothing;