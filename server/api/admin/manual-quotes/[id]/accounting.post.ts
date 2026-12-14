import { requireSuperAdmin } from "~~/server/utils/adminAuth";
import { postManualQuoteToAccounting } from "~~/server/utils/manualQuoteAccounting";

export default defineEventHandler(async (event) => {
  await requireSuperAdmin(event);
  const id = String(getRouterParam(event, "id") || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw createError({ statusCode: 400, statusMessage: "Invalid quote." });
  try {
    return await postManualQuoteToAccounting(id);
  } catch (error: any) {
    throw createError({ statusCode: 500, statusMessage: error?.message || "Unable to post quote to accounting." });
  }
});
