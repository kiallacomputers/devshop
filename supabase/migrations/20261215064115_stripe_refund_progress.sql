alter table public.product_credit_parts
 add column stripe_state text check(stripe_state in ('submitting','pending','requires_action','failed','canceled','succeeded','unknown')),
 add column stripe_reference text,
 add column stripe_updated_at timestamptz;
