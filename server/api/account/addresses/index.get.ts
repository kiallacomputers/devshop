import { throwInternalError } from "~~/server/utils/internalError";
import { requireRequestUser } from "~~/server/utils/requestUser";
import { getAdminSupabase } from "~~/server/utils/adminAuth";

export default defineEventHandler(async (event) => {
  setHeader(event,'Cache-Control','private, no-store')
  const user = await requireRequestUser(event);

  const supabase = getAdminSupabase();
  const { data, error } = await supabase
    .from("customer_addresses")
    .select("id, label, full_name, address_line_1, address_line_2, suburb, state, postcode, country, phone, is_primary, created_at, updated_at")
    .eq("user_id", String(user.id))
    .order("is_primary", { ascending: false })
    .order("created_at", { ascending: true });

  if (error) {
    throwInternalError(event, "CUSTOMER ADDRESS INDEX.GET", error, "Unable to complete your address request. Please try again.");
  }

  return data || [];
});
