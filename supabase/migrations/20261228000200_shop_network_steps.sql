create table public.shop_network_steps(
 id bigint generated always as identity primary key,
 created_at timestamptz not null default now(),
 user_id uuid not null,
 stage text not null,
 ip inet not null,
 country text not null,
 order_id bigint
);
alter table public.shop_network_steps enable row level security;
revoke all on public.shop_network_steps from public,anon,authenticated;
grant insert,select on public.shop_network_steps to service_role;
create index shop_network_user_time on public.shop_network_steps(user_id,created_at desc);
create index shop_network_time on public.shop_network_steps(created_at);
create or replace view public.shop_order_network with (security_invoker=true) as
 select o.id as order_id,c.created_at,c.ip,c.country,
  array(select distinct s.stage || ' · ' || host(s.ip) || ' (' || s.country || ')'
    from public.shop_network_steps s where s.user_id=o.user_id
    and s.created_at between c.created_at-interval '2 hours' and c.created_at+interval '24 hours'
    and (s.order_id=o.id or (s.order_id is null and s.created_at<=c.created_at))
    and s.ip<>c.ip limit 10) as changes
 from public.shop_checkout_ips c join public.orders o on o.stripe_session_id=c.session_ref;
select cron.schedule('shop-step-retention','21 17 * * *',$job$
 delete from public.shop_network_steps where created_at < now()-interval '90 days';
$job$);