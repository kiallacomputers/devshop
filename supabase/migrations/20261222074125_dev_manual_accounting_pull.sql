-- Manual runs use the same lock, source and apply rules as the scheduled pull.
alter table kc_catalogue.runs add column manual_id uuid unique;
create or replace function kc_catalogue.run_daily() returns void language plpgsql set search_path=pg_catalog,kc_catalogue as $$
declare result jsonb; job bigint;
begin
 if not pg_try_advisory_xact_lock(hashtext('devkc-accounting-pull')) then return;end if;
 if exists(select from runs where manual_id is null and status='complete' and (started at time zone 'Australia/Sydney')::date=(now() at time zone 'Australia/Sydney')::date) then return;end if;
 insert into runs(status) values('running') returning id into job;
 begin
  result:=kc_catalogue.apply_items(kc_catalogue.fetch_items());
  update runs set status='complete',inserted=(result->>'inserted')::int,updated=(result->>'updated')::int,
   skipped=(result->>'skipped')::int,conflicts=(result->>'conflicts')::int where id=job;
 exception when others then
  update runs set status='failed',issue='Import rolled back. Check catalogue access and data. SQLSTATE '||sqlstate where id=job;
 end;
end $$;
revoke all on function kc_catalogue.run_daily() from public,anon,authenticated;

create function public.dev_manual_accounting_pull(issued bigint, nonce uuid, signature text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,kc_catalogue as $$
declare
 signing_key text;
 expected text;
 job bigint;
 result jsonb;
begin
 if issued is null or nonce is null or length(signature) is distinct from 64
 or abs(extract(epoch from clock_timestamp())-issued)>60
 then raise exception 'Invalid sync request' using errcode='42501'; end if;
 select encode(sha256(convert_to(decrypted_secret,'UTF8')),'hex') into strict signing_key
 from vault.decrypted_secrets where name='accounting_dev_catalogue_read';
 expected:=encode(extensions.hmac('devkc:manual:v1:'||issued||':'||nonce,signing_key,'sha256'),'hex');
 if sha256(convert_to(signature,'UTF8')) is distinct from sha256(convert_to(expected,'UTF8'))
 then raise exception 'Invalid sync request' using errcode='42501'; end if;
 if not pg_try_advisory_xact_lock(hashtext('devkc-accounting-pull')) then
   return jsonb_build_object('status','busy');
 end if;
 if exists(select from runs where manual_id=nonce) then
   raise exception 'Expired sync request' using errcode='42501';
 end if;
 insert into runs(status,manual_id) values('running',nonce) returning id into job;
 begin
  result:=kc_catalogue.apply_items(kc_catalogue.fetch_items());
  update runs set status='complete',inserted=(result->>'inserted')::int,updated=(result->>'updated')::int,
   skipped=(result->>'skipped')::int,conflicts=(result->>'conflicts')::int where id=job;
  return result||jsonb_build_object('status','complete');
 exception when others then
  update runs set status='failed',issue='Manual sync rolled back. SQLSTATE '||sqlstate where id=job;
  return jsonb_build_object('status','failed');
 end;
end $$;
revoke all on function public.dev_manual_accounting_pull(bigint,uuid,text) from public,anon,authenticated;
grant execute on function public.dev_manual_accounting_pull(bigint,uuid,text) to anon;
