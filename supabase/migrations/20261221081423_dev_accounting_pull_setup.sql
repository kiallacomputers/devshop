create schema kc_catalogue;
revoke all on schema kc_catalogue from public,anon,authenticated;
create extension http with schema kc_catalogue;
revoke all on all functions in schema kc_catalogue from public,anon,authenticated;
do $setup$
begin
 if not exists(select 1 from vault.secrets where name='accounting_dev_catalogue_read') then
  perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'accounting_dev_catalogue_read','DEV shop read-only catalogue pull');
 end if;
end $setup$;
create table kc_catalogue.runs(id bigint generated always as identity primary key, started timestamptz default clock_timestamp(), status text not null, inserted int default 0, updated int default 0, skipped int default 0, conflicts int default 0, issue text);
create table kc_catalogue.links(source_key text primary key, product_id bigint unique not null, last_stock int, last_sync timestamptz default now());
revoke all on all tables in schema kc_catalogue from public,anon,authenticated;