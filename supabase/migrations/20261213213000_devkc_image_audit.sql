create or replace function public.devkc_image_audit() returns jsonb language sql stable security invoker set search_path='' as $$
with sizes as (select name,coalesce(metadata->>'mimetype','unknown') mime,case when metadata->>'size' ~ '^[0-9]+$' then (metadata->>'size')::numeric else 0 end bytes from storage.objects where bucket_id='products')
select jsonb_build_object('total',count(*),'bytes',coalesce(sum(bytes),0),'oversized',count(*) filter(where bytes>512000),'formats',(select coalesce(jsonb_agg(to_jsonb(f)),'[]'::jsonb) from (select mime,count(*) as count,sum(bytes) bytes from sizes group by mime order by sum(bytes) desc) f),'largest',(select coalesce(jsonb_agg(to_jsonb(l)),'[]'::jsonb) from (select name,mime,bytes from sizes where bytes>512000 order by bytes desc,name limit 200) l)) from sizes;
$$;
revoke all on function public.devkc_image_audit() from public,anon,authenticated;
grant execute on function public.devkc_image_audit() to service_role;