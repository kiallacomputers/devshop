import {networkStep} from '~~/server/utils/shopNetwork'
import { getAdminSupabase } from "~~/server/utils/adminAuth";
import { requireRequestUser } from "~~/server/utils/requestUser";
import { throwInternalError } from "~~/server/utils/internalError";
import { isStripeCheckoutSessionId } from "~~/server/utils/paymentSecurity";

export default defineEventHandler(async (event) => {
  const user: any = await requireRequestUser(event);
  const sessionId = String(getQuery(event).session_id || "").trim();

  if (!sessionId || !isStripeCheckoutSessionId(sessionId)) {
    throw createError({
      statusCode: 400,
      statusMessage: "Stripe checkout session is required.",
    });
  }

  const supabase = getAdminSupabase();

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select(`
      id,
      user_id,
      stripe_session_id,
      customer_email,
      customer_name,
      total,
      status,
      shipping_name,
      shipping_address_line_1,
      shipping_address_line_2,
      shipping_suburb,
      shipping_state,
      shipping_postcode,
      shipping_country,
      shipping_method,
      shipping_service_code,
      shipping_cost,
      processing_fee,
      created_at
    `)
    .eq("stripe_session_id", sessionId)
    .eq("user_id", String(user.id))
    .maybeSingle();

  if (orderError) {
    throwInternalError(event, "CHECKOUT SUCCESS ORDER LOOKUP ERROR", orderError, "Unable to load your order.");
  }

  if (!order) {
    const {data:review}=await supabase.from('dev_payment_review').select('object_id')
      .eq('object_id',sessionId).eq('checkout_user_id',String(user.id)).limit(1).maybeSingle()
    if(review) throw createError({statusCode:409,statusMessage:'Payment could not be verified. No order was created. Contact the shop before retrying.'})
    throw createError({
      statusCode: 404,
      statusMessage: "Your order is still being finalised.",
    });
  }

  await networkStep(event,user.id,'Confirmation',order.id)
  const { data: items, error: itemsError } = await supabase
    .from("order_items")
    .select("id, order_id, product_id, product_name, quantity, price")
    .eq("order_id", order.id)
    .order("id", { ascending: true });

  if (itemsError) {
    throwInternalError(event, "CHECKOUT SUCCESS ITEMS ERROR", itemsError, "Unable to load your order items.");
  }

  return {
    ...order,
    items: items || [],
  };
});
