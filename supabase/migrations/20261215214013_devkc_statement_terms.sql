create table public.kc_statement_terms (
 account text primary key check(length(account) between 1 and 1024),
 days smallint check(days in (7,14,30)),
 updated_by uuid not null,
 updated_at timestamptz not null default now()
);
alter table public.kc_statement_terms enable row level security;
revoke all on public.kc_statement_terms from public,anon,authenticated;
grant select,insert,update on public.kc_statement_terms to service_role;