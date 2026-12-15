import { getAdminSupabase, getAdminUser, requireAdmin } from "~~/server/utils/adminAuth";

export default defineEventHandler(async event => {
  await requireAdmin(event);
  const admin = await getAdminUser(event);
  if (!admin.isSuperAdmin && !admin.permissions?.["business.analytics"]) throw createError({statusCode:403});
  const days = Number(getQuery(event).days ?? 30);
  if (![1,7,30,90].includes(days)) throw createError({statusCode:400});
  setResponseHeader(event,"Cache-Control","private, no-store");
  const {data,error} = await getAdminSupabase().rpc("store_sales_summary",{p_days:days});
  if (error) throw createError({statusCode:500,statusMessage:"Sales summary unavailable"});
  return data;
});
