import { getAdminSupabase } from "~~/server/utils/adminAuth";

export async function postPaidOrderToAccounting(orderId: number) {
  if (!Number.isSafeInteger(orderId) || orderId <= 0) throw createError({statusCode:400,statusMessage:"Invalid order ID"});
  const { data, error } = await getAdminSupabase().rpc("post_paid_order_atomic", { p_order_id: orderId });
  if (error) throw createError({statusCode:500,statusMessage:"Accounting posting failed",cause:error});
  if (!data) throw createError({statusCode:500,statusMessage:"Accounting posting returned no invoice"});
  return data;
}
