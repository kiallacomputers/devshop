import {completeAddress} from '~~/shared/primaryAddress.mjs'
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
    .select("id,full_name,address_line_1,suburb,state,postcode,country")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (existingError) throwInternalError(event, "CUSTOMER ADDRESS [ID]/PRIMARY.PUT", existingError, "Unable to complete your address request. Please try again.");
  if (!existing) {
    await auditOwnedResourceMiss(event, { resourceType: "customer_address", resourceId: id, actorId: user.id });
    throw createError({ statusCode: 404, statusMessage: "Address not found." });
  }

  if (!completeAddress(existing)) throw createError({statusCode:400,statusMessage:'Edit this address and complete all required fields first.'})
  const now = new Date().toISOString();
  const { error: clearError } = await supabase
    .from("customer_addresses")
    .update({ is_primary: false, updated_at: now })
    .eq("user_id", userId)
    .eq("is_primary", true);

  if (clearError) throwInternalError(event, "CUSTOMER ADDRESS [ID]/PRIMARY.PUT", clearError, "Unable to complete your address request. Please try again.");

  const { data, error } = await supabase
    .from("customer_addresses")
    .update({ is_primary: true, updated_at: now })
    .eq("id", id)
    .eq("user_id", userId)
    .select()
    .single();

  if (error) throwInternalError(event, "CUSTOMER ADDRESS [ID]/PRIMARY.PUT", error, "Unable to complete your address request. Please try again.");
  return data;
});
