import { getAdminSupabase, requireAdmin } from "~~/server/utils/adminAuth";

export default defineEventHandler(async (event) => {
  await requireAdmin(event);

  const supabase = getAdminSupabase();

  const compact = true;
  const { data, error } = await supabase
    .from("products")
    .select(`
      ${compact ? "id,name,slug,product_code,category_id,price,stock,low_stock_level,active,featured,refurbished,images,has_variants" : "*"},
      categories (
        id,
        name,
        slug,
        parent_id
      ),
      product_variants (
        id,
        name,
        product_code,
        stock,
        active
      )
    `)
    .order("name", { ascending: true });

  if (error) {
    console.error("ADMIN PRODUCTS ERROR:", error);

    throw createError({
      statusCode: 500,
      statusMessage: error.message || "Unable to load products",
    });
  }

  return data ?? [];
});
