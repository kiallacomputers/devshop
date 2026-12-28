create table public.shop_access_rules (
 id smallint primary key check(id=1),
 australia_only boolean not null default true,
 blocked text[] not null default '{}',
 trusted text[] not null default '{}',
 version int not null default 1,
 check (not (blocked && trusted))
);
insert into public.shop_access_rules(id) values (1);
create table public.shop_access_denials (
 id bigint generated always as identity primary key,
 created_at timestamptz not null default now(),
 ip inet not null,
 country text not null,
 reason text not null
);
create index shop_denials_time on public.shop_access_denials(created_at desc);
create table public.shop_checkout_ips (
 session_ref text primary key,
 created_at timestamptz not null default now(),
 ip inet not null,
 country text not null
);
create index shop_checkout_time on public.shop_checkout_ips(created_at desc);
alter table public.shop_access_rules enable row level security;
alter table public.shop_access_denials enable row level security;
alter table public.shop_checkout_ips enable row level security;
revoke all on public.shop_access_rules,public.shop_access_denials,public.shop_checkout_ips from public,anon,authenticated;
grant select,update on public.shop_access_rules to service_role;
grant select,insert on public.shop_access_denials,public.shop_checkout_ips to service_role;
create view public.shop_order_network with (security_invoker=true) as
 select o.id as order_id,c.created_at,c.ip,c.country
 from public.shop_checkout_ips c join public.orders o on o.stripe_session_id=c.session_ref;
revoke all on public.shop_order_network from public,anon,authenticated;
grant select on public.shop_order_network to service_role;
select cron.schedule('shop-network-retention','19 17 * * *',$job$
 delete from public.shop_access_denials where created_at < now()-interval '30 days';
 delete from public.shop_checkout_ips where created_at < now()-interval '90 days';
$job$);