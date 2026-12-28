import { getAdminSupabase, requireAdmin } from "~~/server/utils/adminAuth";
import { processBackInStockNotifications } from "~~/server/utils/backInStockNotifications";
import { getStandardPricingLevel } from "~~/server/utils/customerPricing";
import { getSiteOrigin } from "~~/server/utils/siteUrl";

const cleanSlug = (value: unknown) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const normaliseImages = (value: unknown) => {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  return [];
};

const normaliseRelatedProductIds = (value: unknown) => {
  if (!Array.isArray(value)) return [] as number[];
  const ids = value
    .map((item) => Number(item))
    .filter((item) => Number.isInteger(item) && item > 0);
  return [...new Set(ids)].slice(0, 4);
};

const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const roundToNearestFive = (value: number) => {
  if (value <= 0) return 0;
  return Math.max(1, Math.round(value));
};

export default defineEventHandler(async (event) => {
  await requireAdmin(event);
  const id = getRouterParam(event, "id");
  if (!id) throw createError({ statusCode: 400, statusMessage: "Product ID is required" });

  const body = await readBody(event);
  const name = String(body?.name || "").trim();
  const slug = cleanSlug(body?.slug || name);
  const productCode = String(body?.product_code || "").trim();
  const brand = String(body?.brand || "").trim();
  const gtin = String(body?.gtin || "").replace(/\s+/g, "").trim();
  const mpn = String(body?.mpn || "").trim();
  const seoTitle = String(body?.seo_title || "").trim();
  const seoDescription = String(body?.seo_description || "").trim();
  const hasVariants = body?.has_variants === true;
  const buyPriceExGst = Number(body?.buy_price_ex_gst);
  const rrpMarkupPercent = Number(body?.rrp_markup_percent);
  const pricingLevelMarkupOverridePercent = Number(body?.pricing_level_markup_override_percent ?? 0);
  const stock = Number(body?.stock);
  const lowStockLevel = Number(body?.low_stock_level);
  const reorderLevel = Number(body?.reorder_level);
  const targetStockLevel = Number(body?.target_stock_level);
  const weightKg = body?.weight_kg === undefined ? undefined : Number(body.weight_kg);
  const lengthCm = body?.length_cm === undefined ? undefined : Number(body.length_cm);
  const widthCm = body?.width_cm === undefined ? undefined : Number(body.width_cm);
  const heightCm = body?.height_cm === undefined ? undefined : Number(body.height_cm);
  const relatedProductIds = normaliseRelatedProductIds(body?.related_product_ids);
  const standardPricingLevel = await getStandardPricingLevel();
  const sellMarkupPercent = standardPricingLevel.markupPercent;

  if (!name) throw createError({ statusCode: 400, statusMessage: "Product name is required" });
  if (!slug) throw createError({ statusCode: 400, statusMessage: "Product slug is required" });
  if (!hasVariants && !productCode) throw createError({ statusCode: 400, statusMessage: "Product code is required for a product without variants" });
  if (gtin && !/^\d{8}$|^\d{12}$|^\d{13}$|^\d{14}$/.test(gtin)) {
    throw createError({ statusCode: 400, statusMessage: "GTIN must contain 8, 12, 13 or 14 digits" });
  }

  for (const [label, value] of [
    ["Buy price ex GST", buyPriceExGst],
    ["RRP markup", rrpMarkupPercent],
  ] as const) {
    if (!Number.isFinite(value) || value < 0) {
      throw createError({ statusCode: 400, statusMessage: `${label} must be a valid number of 0 or more` });
    }
  }

  if (!Number.isFinite(pricingLevelMarkupOverridePercent)) {
    throw createError({ statusCode: 400, statusMessage: "Pricing level override must be a valid percentage" });
  }

  if (!Number.isInteger(stock) || stock < 0) {
    throw createError({ statusCode: 400, statusMessage: "Stock must be a whole number of 0 or more" });
  }
  for (const [label, value] of [["Low stock level", lowStockLevel], ["Reorder level", reorderLevel], ["Target stock level", targetStockLevel]] as const) {
    if (!Number.isInteger(value) || value < 0) throw createError({ statusCode: 400, statusMessage: `${label} must be a whole number of 0 or more` });
  }
  if (reorderLevel < lowStockLevel) throw createError({ statusCode: 400, statusMessage: "Reorder level must be equal to or higher than the low stock level" });
  if (targetStockLevel < reorderLevel) throw createError({ statusCode: 400, statusMessage: "Target stock level must be equal to or higher than the reorder level" });

  for (const [label, value] of [
    ["Weight", weightKg], ["Length", lengthCm], ["Width", widthCm], ["Height", heightCm],
  ] as const) {
    if (value === undefined) continue // An omitted parcel field retains its stored value.
    if (!Number.isFinite(value) || value <= 0) {
      throw createError({ statusCode: 400, statusMessage: `${label} must be greater than 0` });
    }
  }

  const effectiveStandardMarkupPercent = sellMarkupPercent + pricingLevelMarkupOverridePercent;
  const sellExGst = roundMoney(buyPriceExGst * (1 + effectiveStandardMarkupPercent / 100));
  const rrpExGst = roundMoney(buyPriceExGst * (1 + rrpMarkupPercent / 100));
  const price = roundToNearestFive(sellExGst * 1.1);
  const oldPrice = roundToNearestFive(rrpExGst * 1.1);

  const updates = {
    name,
    slug,
    product_code: productCode || null,
    brand: brand || null,
    gtin: gtin || null,
    mpn: mpn || null,
    seo_title: seoTitle || null,
    seo_description: seoDescription || null,
    has_variants: hasVariants,
    blurb: String(body?.blurb || "").trim() || null,
    description: body?.description ?? [],
    buy_price_ex_gst: roundMoney(buyPriceExGst),
    sell_markup_percent: effectiveStandardMarkupPercent,
    pricing_level_markup_override_percent: pricingLevelMarkupOverridePercent,
    rrp_markup_percent: rrpMarkupPercent,
    price,
    oldPrice,
    stock,
    low_stock_level: lowStockLevel,
    reorder_level: reorderLevel,
    target_stock_level: targetStockLevel,
    ...(weightKg === undefined ? {} : { weight_kg: weightKg }),
    ...(lengthCm === undefined ? {} : { length_cm: lengthCm }),
    ...(widthCm === undefined ? {} : { width_cm: widthCm }),
    ...(heightCm === undefined ? {} : { height_cm: heightCm }),
    active: body?.active !== false,
    featured: body?.featured === true,
    refurbished: body?.refurbished === true,
    images: normaliseImages(body?.images),
    category_id: body?.category_id || null,
  };

  const supabase = getAdminSupabase();
  if (productCode) {
    const { data: codeVariant } = await supabase.from("product_variants").select("id").ilike("product_code", productCode).limit(1).maybeSingle();
    if (codeVariant) throw createError({ statusCode: 409, statusMessage: "That product code is already used by a variant" });
  }
  const { data, error } = await supabase.from("products").update(updates).eq("id", id).select("*").maybeSingle();

  if (error) {
    console.error("ADMIN UPDATE PRODUCT ERROR:", error);
    if (error.code === "23505") {
      throw createError({ statusCode: 409, statusMessage: "A product with this slug already exists" });
    }
    throw createError({ statusCode: 500, statusMessage: error.message || "Unable to update product" });
  }

  if (!data) throw createError({ statusCode: 404, statusMessage: "Product not found" });

  const currentProductId = Number(data.id);
  const relationIds = relatedProductIds.filter((relatedId) => relatedId !== currentProductId);
  const { error: deleteRelatedError } = await supabase
    .from("product_related_products")
    .delete()
    .eq("product_id", currentProductId);
  if (deleteRelatedError) {
    throw createError({ statusCode: 500, statusMessage: deleteRelatedError.message || "Unable to update related products" });
  }
  if (relationIds.length) {
    const { error: insertRelatedError } = await supabase
      .from("product_related_products")
      .insert(relationIds.map((relatedId, index) => ({
        product_id: currentProductId,
        related_product_id: relatedId,
        sort_order: index,
      })));
    if (insertRelatedError) {
      throw createError({ statusCode: 500, statusMessage: insertRelatedError.message || "Unable to save related products" });
    }
  }

  if (!hasVariants && Number(data.stock || 0) > 0) {
    try {
      await processBackInStockNotifications({ productId: Number(data.id), origin: getSiteOrigin(event) });
    } catch (notifyError) {
      console.error("BACK IN STOCK PROCESSING ERROR:", notifyError);
    }
  }
  return data;
});
