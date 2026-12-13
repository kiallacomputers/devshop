create or replace function public.devkc_swap_image_urls(p_old text,p_new text) returns integer language plpgsql security invoker set search_path='' as $$
declare n integer; total integer:=0;
begin
 update public.products p set images=(select jsonb_agg(case when e.value=to_jsonb(p_old) then to_jsonb(p_new) else e.value end order by e.ord)::json from jsonb_array_elements(p.images::jsonb) with ordinality e(value,ord)) where p.images::jsonb @> jsonb_build_array(p_old);
 get diagnostics n=row_count; total:=total+n;
 update public.product_variants p set images=(select jsonb_agg(case when e.value=to_jsonb(p_old) then to_jsonb(p_new) else e.value end order by e.ord) from jsonb_array_elements(p.images) with ordinality e(value,ord)) where p.images @> jsonb_build_array(p_old);
 get diagnostics n=row_count; total:=total+n;
 update public.ads set image_url=p_new where image_url=p_old;
 get diagnostics n=row_count; return total+n;
end $$;
revoke all on function public.devkc_swap_image_urls(text,text) from public,anon,authenticated;
grant execute on function public.devkc_swap_image_urls(text,text) to service_role;
create or replace function public.devkc_apply_image_replacement(p_original text,p_optimized text,p_original_bytes bigint,p_optimized_bytes bigint) returns integer language plpgsql security invoker set search_path='' as $$
declare prefix constant text:='https://jwnpjwgjmufxipttjqdp.supabase.co/storage/v1/object/public/products/'; n integer;
begin
 if p_original !~ '^[a-zA-Z0-9_./-]+$' or p_optimized !~ '^optimized/[a-f0-9-]+\.webp$' then raise exception 'Invalid image path'; end if;
 if not exists(select 1 from storage.objects where bucket_id='products' and name=p_original) or not exists(select 1 from storage.objects where bucket_id='products' and name=p_optimized) then raise exception 'Missing storage object'; end if;
 insert into public.devkc_image_replacements(original_path,optimized_path,original_bytes,optimized_bytes) values(p_original,p_optimized,p_original_bytes,p_optimized_bytes);
 n:=public.devkc_swap_image_urls(prefix||p_original,prefix||p_optimized);
 if n=0 then raise exception 'No matching references'; end if;
 return n;
end $$;
create or replace function public.devkc_rollback_image_replacement(p_id bigint) returns integer language plpgsql security invoker set search_path='' as $$
declare r public.devkc_image_replacements; n integer; prefix constant text:='https://jwnpjwgjmufxipttjqdp.supabase.co/storage/v1/object/public/products/';
begin
 select * into strict r from public.devkc_image_replacements where id=p_id and rolled_back_at is null for update;
 if not exists(select 1 from storage.objects where bucket_id='products' and name=r.original_path) then raise exception 'Original missing'; end if;
 n:=public.devkc_swap_image_urls(prefix||r.optimized_path,prefix||r.original_path);
 update public.devkc_image_replacements set rolled_back_at=now() where id=p_id;
 return n;
end $$;
revoke all on function public.devkc_apply_image_replacement(text,text,bigint,bigint),public.devkc_rollback_image_replacement(bigint) from public,anon,authenticated;
grant execute on function public.devkc_apply_image_replacement(text,text,bigint,bigint),public.devkc_rollback_image_replacement(bigint) to service_role;