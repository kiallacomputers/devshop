create table public.accounting_refund_requests(request_id uuid primary key,order_id bigint not null references public.orders(id),amount_cents bigint not null check(amount_cents>0),created_at timestamptz not null default now(),stripe_refund_id text unique,status text not null default 'uncertain',accounting text not null default 'pending');
create unique index accounting_refund_one_unresolved on public.accounting_refund_requests(order_id) where stripe_refund_id is null;
alter table public.accounting_refund_requests enable row level security;
revoke all on public.accounting_refund_requests from public,anon,authenticated;
grant select,insert,update on public.accounting_refund_requests to service_role;
create function public.reserve_refund_request(p_request uuid,p_order bigint,p_cents bigint) returns public.accounting_refund_requests language plpgsql security invoker set search_path='' as $$
declare r public.accounting_refund_requests%rowtype;
begin
perform 1 from public.orders where id=p_order for update;
if not found then raise exception 'Order not found'; end if;
select * into r from public.accounting_refund_requests where request_id=p_request;
if found then if r.order_id<>p_order or r.amount_cents<>p_cents then raise exception 'Request mismatch'; end if; return r; end if;
insert into public.accounting_refund_requests(request_id,order_id,amount_cents) values(p_request,p_order,p_cents) returning * into r;
return r;
end $$;
revoke all on function public.reserve_refund_request(uuid,bigint,bigint) from public,anon,authenticated;
grant execute on function public.reserve_refund_request(uuid,bigint,bigint) to service_role;