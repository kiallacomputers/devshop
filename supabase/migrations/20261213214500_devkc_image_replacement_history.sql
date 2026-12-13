create table if not exists public.devkc_image_replacements (
 id bigint generated always as identity primary key,
 original_path text not null,
 optimized_path text not null unique,
 original_bytes bigint not null check(original_bytes>0),
 optimized_bytes bigint not null check(optimized_bytes>0 and optimized_bytes<original_bytes),
 created_at timestamptz not null default now(),
 rolled_back_at timestamptz,
 check(original_path<>optimized_path)
);
alter table public.devkc_image_replacements enable row level security;
revoke all on public.devkc_image_replacements from public,anon,authenticated;
grant select,insert,update on public.devkc_image_replacements to service_role;
create unique index if not exists devkc_image_replacements_active_idx on public.devkc_image_replacements(original_path) where rolled_back_at is null;