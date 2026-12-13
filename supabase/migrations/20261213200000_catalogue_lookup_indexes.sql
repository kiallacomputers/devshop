create index if not exists products_active_category_name_idx on public.products (category_id, lower(name), id) where active=true;
create index if not exists products_slug_idx on public.products (slug);
create index if not exists categories_parent_id_idx on public.categories (parent_id);
create index if not exists categories_slug_idx on public.categories (slug);