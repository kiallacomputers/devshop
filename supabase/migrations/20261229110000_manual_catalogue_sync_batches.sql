create table kc_catalogue.manual_batches(
 token uuid primary key, run_id bigint not null, items jsonb not null, feed jsonb, prior_stamp text,
 cursor_pos integer not null default 0,total int not null, added int not null default 0,
 changed int not null default 0,skipped int not null default 0, conflicts int not null default 0,
 touched timestamptz not null default now()
);
revoke all on kc_catalogue.manual_batches from public,anon,authenticated;
create function public.kc_manual_shop_batch(issued bigint,nonce uuid,signature text,batch_start integer)
returns jsonb language plpgsql security definer set search_path='pg_catalog','kc_catalogue' as $fn$
declare signing_key text; expected text; job bigint; result jsonb; feed jsonb; batch jsonb; stamp_before text;
 j manual_batches%rowtype; part jsonb; hidden_count int;
begin
 if batch_start is null or batch_start<0 or issued is null or nonce is null or length(signature) is distinct from 64
 or abs(extract(epoch from clock_timestamp())-issued)>60
 then raise exception 'Invalid sync request' using errcode='42501'; end if;
 select encode(sha256(convert_to(decrypted_secret,'UTF8')),'hex') into strict signing_key
 from vault.decrypted_secrets where name='accounting_dev_catalogue_read';
 expected:=encode(extensions.hmac('devkc:batch:v1:'||issued||':'||nonce||':'||batch_start,signing_key,'sha256'),'hex');
 if sha256(convert_to(signature,'UTF8')) is distinct from sha256(convert_to(expected,'UTF8'))
 then raise exception 'Invalid sync request' using errcode='42501'; end if;
 if not pg_try_advisory_xact_lock(hashtext('devkc-accounting-pull')) then
   return jsonb_build_object('status','busy');
 end if;

 update runs set status='failed',issue='Manual sync interrupted. Completed batches were retained.'
 where status='running' and id in(select run_id from manual_batches where cursor_pos<total and touched<now()-interval '90 seconds');
 delete from manual_batches where touched<now()-interval '15 minutes' or (cursor_pos<total and touched<now()-interval '90 seconds');
 select * into j from manual_batches where token=nonce for update;
 if not found then
  if batch_start<>0 or exists(select from runs where manual_id=nonce) then return '{"status":"expired"}';end if;
  if exists(select from manual_batches where cursor_pos<total) then return '{"status":"busy"}';end if;
  insert into runs(status,manual_id) values('running',nonce) returning id into job;
   select stamp into stamp_before from store_state where singleton;
 feed:=kc_catalogue.accounting_request('catalogue','',coalesce(stamp_before,''));
 if feed->>'unchanged'='true' and stamp_before=feed->>'stamp' then
  feed:=null;batch:='[]';
 else
 if (feed->>'version'='2' and jsonb_typeof(feed->'items')='array' and length(feed->>'stamp')>0) is not true then raise exception 'Incomplete feed';end if;
 if exists(select from jsonb_array_elements(feed->'items') v where v->>'hidden' is distinct from 'true' and
 (nullif(trim(v->>'sku'),'') is null or nullif(v->>'key','') is null or jsonb_typeof(v->'tiers') is distinct from 'object' or (v->>'price')::numeric<=0))
 or exists(select from jsonb_array_elements(feed->'items') v where v->>'hidden' is distinct from 'true' group by upper(trim(v->>'sku')) having count(*)>1) then raise exception 'Invalid or duplicate listings';end if;
 select jsonb_agg(v) into batch from jsonb_array_elements(feed->'items') v
 left join links l on l.source_key=v->>'key' left join public.products p on p.id=l.product_id left join store_prices sp on sp.product_id=p.id
 where v->>'hidden' is distinct from 'true' and (p.active is not true or sp.fingerprint is distinct from md5(v::text) or p.featured is distinct from (v->>'featured')::boolean or p.price::numeric<>(v->>'price')::numeric);
 end if;

  batch:=coalesce(batch,'[]');
  if exists(select from jsonb_array_elements(batch) v group by upper(trim(v->>'sku')) having count(*)>1)
    or exists(select from jsonb_array_elements(batch) v group by v->>'key' having count(*)>1) then raise exception 'Duplicate listings';end if;
  select coalesce(jsonb_agg(v order by v->>'key'),'[]') into batch from jsonb_array_elements(batch) v;
  insert into manual_batches(token,run_id,items,feed,total,prior_stamp)
   values(nonce,job,batch,feed,jsonb_array_length(batch),stamp_before) returning * into j;
 elsif batch_start>j.cursor_pos then return '{"status":"expired"}';
 elsif j.cursor_pos<j.total and (exists(select from runs where id>j.run_id and status='complete') or (select stamp from store_state where singleton) is distinct from j.prior_stamp) then
  update runs set status='failed',issue='A newer catalogue has superseded the manual sync.' where id=j.run_id;
  delete from manual_batches where token=nonce;
  return '{"status":"expired"}';
 end if;
 if j.cursor_pos=batch_start and (j.cursor_pos<j.total or job is not null) then
  if j.total>0 then
   select jsonb_agg(j.items->i order by i) into part from generate_series(j.cursor_pos,least(j.cursor_pos+24,j.total-1)) i;
   result:=kc_catalogue.apply_items(part);
   j.cursor_pos:=j.cursor_pos+jsonb_array_length(part);
   j.added:=j.added+(result->>'inserted')::int;
   j.changed:=j.changed+(result->>'updated')::int;
   j.skipped:=j.skipped+(result->>'skipped')::int;
   j.conflicts:=j.conflicts+(result->>'conflicts')::int;
  end if;
  if j.cursor_pos=j.total then
   if j.feed is not null then
 feed:=j.feed;
 if (kc_catalogue.accounting_request('catalogue','',feed->>'stamp')->>'unchanged') is distinct from 'true' then raise exception 'Catalogue changed' using errcode='40001';end if;
 result:=jsonb_build_object('skipped',j.skipped);
  -- A listing which could not be matched is never made available for checkout.
 with allowed as (select l.product_id from jsonb_array_elements(feed->'items') v join links l on l.source_key=v->>'key'
 join public.products p on p.id=l.product_id and upper(trim(p.product_code))=upper(trim(v->>'sku')) where v->>'hidden' is distinct from 'true'),
 hidden as (update public.products p set active=false,featured=false where active and not exists(select from allowed a where a.product_id=p.id) returning p.id)
 update links l set hidden_by_accounting=true,last_sync=now() from hidden h where h.id=l.product_id;
 get diagnostics hidden_count=row_count;
 update store_state set stamp=case when (result->>'skipped')::int>0 then null else feed->>'stamp' end,checked_at=now() where singleton;

 j.changed:=j.changed+hidden_count;
 end if;
   j.items:='[]';j.feed:=null;
  end if;
  update runs set status=case when j.cursor_pos=j.total then 'complete' else 'running' end,inserted=j.added,
   updated=j.changed,skipped=j.skipped,conflicts=j.conflicts where id=j.run_id;
  update manual_batches set items=j.items,feed=j.feed,cursor_pos=j.cursor_pos,added=j.added,changed=j.changed,
   skipped=j.skipped,conflicts=j.conflicts,touched=now() where token=nonce;
 end if;
 return jsonb_build_object('status',case when j.cursor_pos=j.total then 'complete' else 'more' end,
  'processed',j.cursor_pos,'total',j.total,'inserted',j.added,'updated',j.changed,'skipped',j.skipped,'conflicts',j.conflicts);
end $fn$;
revoke all on function public.kc_manual_shop_batch(bigint,uuid,text,integer) from public,authenticated;
grant execute on function public.kc_manual_shop_batch(bigint,uuid,text,integer) to anon,service_role;
notify pgrst,'reload schema';
