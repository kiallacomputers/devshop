CREATE OR REPLACE FUNCTION public.kc_shop_link_status(issued bigint, nonce uuid, signature text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'kc_catalogue'
AS $function$
declare
 signing_key text;
 expected text;
begin
 if issued is null or nonce is null or length(signature) is distinct from 64
 or abs(extract(epoch from clock_timestamp())-issued)>60
 then raise exception 'Invalid sync request' using errcode='42501'; end if;
 select encode(sha256(convert_to(decrypted_secret,'UTF8')),'hex') into strict signing_key
 from vault.decrypted_secrets where name='accounting_dev_catalogue_read';
 expected:=encode(extensions.hmac('devkc:links:v1:'||issued||':'||nonce,signing_key,'sha256'),'hex');
 if sha256(convert_to(signature,'UTF8')) is distinct from sha256(convert_to(expected,'UTF8'))
 then raise exception 'Invalid sync request' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('key',l.source_key,'price',p.price,'active',p.active and not l.hidden_by_accounting,'lastSync',l.last_sync,'warehouseAt',p.leader_stock_updated_at)),'[]'::jsonb)
   from kc_catalogue.links l join public.products p on p.id=l.product_id
   where l.source_key='shop:'||p.id or l.source_key='sku:'||upper(trim(p.product_code)));
end $function$
;
revoke all on function public.kc_shop_link_status(bigint,uuid,text) from public,anon,authenticated;
grant execute on function public.kc_shop_link_status(bigint,uuid,text) to anon,authenticated;
