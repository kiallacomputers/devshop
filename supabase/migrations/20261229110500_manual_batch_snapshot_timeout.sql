-- Allow the signed batch RPC to read the Accounting snapshot (18s HTTP cap).
alter function public.kc_manual_shop_batch(bigint,uuid,text,integer) set statement_timeout='25s';
notify pgrst,'reload schema';
