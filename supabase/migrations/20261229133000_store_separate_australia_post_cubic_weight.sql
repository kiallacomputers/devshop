-- Australia Post cubic kg = centimetres cubed x 250 / 1,000,000.
-- Keep the exact value. Round only for display. A missing side is unknown.
set local lock_timeout = '3s';
alter table public.products add column cubic_weight_kg numeric
generated always as (
 case when length_cm > 0 and width_cm > 0 and height_cm > 0
  and greatest(length_cm,width_cm,height_cm) < 'Infinity'::numeric
 then trim_scale(length_cm * width_cm * height_cm * 0.00025) end
) stored;
comment on column public.products.cubic_weight_kg is
 'Australia Post volumetric weight in kg. Never substitute for physical weight_kg.';
do $edit$
declare src text:=pg_get_functiondef('public.kc_shop_link_status(bigint,uuid,text)'::regprocedure);
begin
 if strpos(src,$a$'missingFreight',$a$)=0 then raise exception 'Unexpected Shop link format'; end if;
 execute replace(src,$a$'missingFreight',$a$,$b$'cubicWeightKg',p.cubic_weight_kg,'missingWeight',coalesce(p.weight_kg,0)<=0,'missingFreight',$b$);
end $edit$;
notify pgrst,'reload schema';
