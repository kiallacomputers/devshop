import { getAdminSupabase } from "~~/server/utils/adminAuth";
import { enforceRateLimit } from "~~/server/utils/rateLimit";

const cachedSummary = defineCachedFunction(async (ids: number[]) => {
  const totals: Record<string, { average: number; count: number }> = {};
  for (const id of ids) totals[id] = { average: 0, count: 0 };
  const db = getAdminSupabase();
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await db.from("product_reviews").select("product_id,rating").in("product_id", ids).eq("status", "approved").order("id").range(offset, offset + 499);
    if (error) throw createError({ statusCode: 500, statusMessage: "Unable to load ratings" });
    for (const row of data || []) {
      const entry = totals[String(row.product_id)];
      if (entry) { entry.average += Number(row.rating || 0); entry.count++; }
    }
    if (!data || data.length < 500) break;
  }
  for (const entry of Object.values(totals)) entry.average = entry.count ? Number((entry.average / entry.count).toFixed(1)) : 0;
  return totals;
}, { name: "approved-product-rating-summary", maxAge: 60, swr: false, getKey: (ids: number[]) => ids.join("-") });

export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, { bucket: "review-summary", max: 120, windowSeconds: 300 });
  const raw = getQuery(event).ids;
  if (typeof raw !== "string" || raw.length > 2000) throw createError({ statusCode: 400, statusMessage: "Invalid product IDs" });
  const ids = [...new Set(raw.split(",").map(Number))];
  if (!ids.length || ids.length > 50 || ids.some(id => !Number.isSafeInteger(id) || id <= 0)) throw createError({ statusCode: 400, statusMessage: "Invalid product IDs" });
  return cachedSummary(ids.sort((a,b) => a-b));
});
