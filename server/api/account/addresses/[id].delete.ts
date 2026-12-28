import { throwInternalError } from "~~/server/utils/internalError";
import { requireRequestUser } from "~~/server/utils/requestUser";
import { getAdminSupabase } from "~~/server/utils/adminAuth";
import { auditOwnedResourceMiss } from "~~/server/utils/dataAccessSecurity";

export default defineEventHandler(async (event) => {
  const user = await requireRequestUser(event);

  const id = getRouterParam(event, "id");
  if (!id || !/^\d+$/.test(id)) throw createError({ statusCode: 400, statusMessage: "Invalid address ID." });

  const supabase = getAdminSupabase();
  const userId = String(user.id);

  const { data: existing, error: existingError } = await supabase
    .from("customer_addresses")
    .select("id, is_primary")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (existingError) throwInternalError(event, "CUSTOMER ADDRESS [ID].DELETE", existingError, "Unable to complete your address request. Please try again.");
  if (!existing) {
    await auditOwnedResourceMiss(event, { resourceType: "customer_address", resourceId: id, actorId: user.id });
    throw createError({ statusCode: 404, statusMessage: "Address not found." });
  }

  if (existing.is_primary) throw createError({statusCode:409,statusMessage:'Choose a different primary address before deleting this one.'})
  const { error } = await supabase
    .from("customer_addresses")
    .delete()
    .eq("is_primary", false)
    .eq("id", id)
    .eq("user_id", userId);

  if (error) throwInternalError(event, "CUSTOMER ADDRESS [ID].DELETE", error, "Unable to complete your address request. Please try again.");

  return { success: true };
});
