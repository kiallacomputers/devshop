import { reconcileStripeRefund } from "~~/server/utils/stripeRefundAccounting";
import type StripeTypes from "stripe";
import { getAdminSupabase } from "~~/server/utils/adminAuth";
import { sendOrderEmails } from "~~/server/utils/orderEmail";
import { throwInternalError } from "~~/server/utils/internalError";
import { postPaidOrderToAccounting } from "~~/server/utils/accountingSales";
import { auditPaymentSecurity } from "~~/server/utils/paymentSecurity";

export default defineEventHandler(async (event) => {
  console.log("=================================");
  console.log("🔥 STRIPE WEBHOOK HIT");
  console.log("=================================");

  const config = useRuntimeConfig();
  const stripeSecretKey = String(process.env.STRIPE_SECRET_KEY || config.stripeSecretKey || "").trim();
  if (!/^(sk|rk)_test_\S+$/.test(stripeSecretKey)) {
    throw createError({ statusCode: 503, statusMessage: "Sandbox requires a Stripe test-mode secret key." });
  }
  const stripeWebhookSecret = String(process.env.STRIPE_WEBHOOK_SECRET || config.stripeWebhookSecret || "").trim();

  if (!stripeSecretKey) {
    console.error("❌ STRIPE_SECRET_KEY IS MISSING");

    throw createError({
      statusCode: 500,
      statusMessage: "Stripe secret key is not configured",
    });
  }

  if (!stripeWebhookSecret) {
    console.error("❌ STRIPE_WEBHOOK_SECRET IS MISSING");

    throw createError({
      statusCode: 500,
      statusMessage: "Stripe webhook secret is not configured",
    });
  }

  const { default: Stripe } = await import("stripe");
  const stripe = new Stripe(stripeSecretKey);

  // ========================================
  // RAW BODY + SIGNATURE
  // ========================================

  const body = await readRawBody(event);
  const signature = getHeader(event, "stripe-signature");

  if (!body || !signature) {
    console.error("❌ MISSING WEBHOOK BODY OR SIGNATURE");
    await auditPaymentSecurity(event, "payment.webhook_rejected", "denied", { reason: "missing_body_or_signature" }, "warning");

    throw createError({
      statusCode: 400,
      statusMessage: "Missing Stripe webhook data",
    });
  }

  // ========================================
  // VERIFY EVENT
  // ========================================

  let stripeEvent: StripeTypes.Event;

  try {
    stripeEvent = stripe.webhooks.constructEvent(
      body,
      signature,
      stripeWebhookSecret,
    );
  } catch (error: any) {
    console.error(
      "❌ STRIPE WEBHOOK SIGNATURE ERROR:",
      error?.message || error,
    );
    await auditPaymentSecurity(event, "payment.webhook_rejected", "denied", { reason: "invalid_signature" }, "critical");

    throw createError({
      statusCode: 400,
      statusMessage: "Invalid Stripe webhook signature",
    });
  }

  if (stripeEvent.livemode !== false) {
    throw createError({ statusCode: 400, statusMessage: "Live Stripe events are not accepted in sandbox." });
  }

  if (stripeEvent.type.startsWith("checkout.session.")) {
    const checkout = stripeEvent.data.object as StripeTypes.Checkout.Session;
    const meta = checkout.metadata;
    if (meta?.checkout_kind === "devkc_invoice") {
      const db = getAdminSupabase();
      if (stripeEvent.type === "checkout.session.expired") {
        const { error } = await db.from("invoice_checkout_attempts").update({active:false})
          .eq("id",meta.attempt_id).eq("session_id",checkout.id).eq("active",true);
        if (error) throw createError({statusCode:503});
        return {received:true};
      }
      if (!["checkout.session.completed","checkout.session.async_payment_succeeded"].includes(stripeEvent.type)
          || checkout.payment_status !== "paid") return {received:true,ignored:true};
      const intent = typeof checkout.payment_intent === "string" ? checkout.payment_intent : checkout.payment_intent?.id;
      if (!intent || !meta.attempt_id || !meta.invoice_id || checkout.livemode !== false ||
          checkout.mode !== "payment" || checkout.currency !== "aud" || !checkout.amount_total)
        throw createError({statusCode:400,statusMessage:"Invalid invoice payment"});
      const {data,error} = await db.rpc("post_invoice_receipt",{
        p_invoice:meta.invoice_id,p_cents:checkout.amount_total,
        p_date:new Intl.DateTimeFormat("sv-SE",{timeZone:"Australia/Sydney"}).format(new Date(stripeEvent.created*1000)),
        p_method:"Stripe",p_reference:intent,p_attempt:meta.attempt_id,p_session:checkout.id,p_event:stripeEvent.id
      });
      if (error) throw createError({statusCode:503,statusMessage:"Invoice reconciliation pending"});
      return {received:true,duplicate:!!data?.duplicate};
    }
  }

  console.log("EVENT ID:", stripeEvent.id);
  console.log("EVENT TYPE:", stripeEvent.type);

  if (stripeEvent.type === "refund.failed" || stripeEvent.type === "refund.created" || stripeEvent.type === "refund.updated" || stripeEvent.type === "charge.refund.updated") {
    return await reconcileStripeRefund(stripe, (stripeEvent.data.object as StripeTypes.Refund).id);
  }


  if (stripeEvent.type !== "checkout.session.completed" && stripeEvent.type !== "checkout.session.async_payment_succeeded") {
    console.log("IGNORED EVENT:", stripeEvent.type);

    return {
      received: true,
      ignored: true,
    };
  }

  // ========================================
  // CHECKOUT SESSION
  // ========================================

  const session =
    stripeEvent.data.object as StripeTypes.Checkout.Session;

  console.log("SESSION ID:", session.id);
  console.log("PAYMENT STATUS:", session.payment_status);

  const expectedAmountCents = Number(session.metadata?.expected_amount_cents || 0);
  const actualAmountCents = Number(session.amount_total || 0);
  const sessionCurrency = String(session.currency || "").toLowerCase();
  const checkoutKind = String(session.metadata?.checkout_kind || "legacy");

  if (session.mode !== "payment" || sessionCurrency !== "aud" || !Number.isSafeInteger(actualAmountCents) || actualAmountCents <= 0) {
    await auditPaymentSecurity(event, "payment.session_rejected", "denied", {
      session_id: session.id, reason: "invalid_payment_session", currency: sessionCurrency, mode: session.mode, amount_cents: actualAmountCents, checkout_kind: checkoutKind,
    }, "critical");
    throw createError({ statusCode: 400, statusMessage: "Invalid Stripe payment session" });
  }

  // New checkout sessions carry the exact server-calculated total in signed Stripe
  // metadata. Legacy sessions created before this security stage remain processable.
  if ((checkoutKind !== "legacy" && (!Number.isSafeInteger(expectedAmountCents) || expectedAmountCents <= 0)) || (expectedAmountCents > 0 && expectedAmountCents !== actualAmountCents)) {
    await auditPaymentSecurity(event, "payment.amount_mismatch", "denied", {
      session_id: session.id, expected_amount_cents: expectedAmountCents, actual_amount_cents: actualAmountCents, checkout_kind: checkoutKind,
    }, "critical");
    throw createError({ statusCode: 400, statusMessage: "Stripe payment amount does not match checkout" });
  }

  if (session.payment_status !== "paid") {
    console.log("⚠️ SESSION COMPLETED BUT PAYMENT NOT PAID");
    await auditPaymentSecurity(event, "payment.unpaid_session", "denied", { session_id: session.id, payment_status: session.payment_status, checkout_kind: checkoutKind }, "warning");

    return {
      received: true,
      unpaid: true,
    };
  }

  // Use metadata first, then client_reference_id.
  const userId = String(
    session.metadata?.user_id ||
      session.client_reference_id ||
      "",
  );

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
    console.error("❌ NO SUPABASE USER ID ON STRIPE SESSION", {
      sessionId: session.id,
    });

    throw createError({
      statusCode: 500,
      statusMessage: "Stripe session has no Supabase user ID",
    });
  }


  const supabase = getAdminSupabase();

  const trackedCartId = String(session.metadata?.abandoned_cart_id || "");
  if (trackedCartId) {
    const now = new Date().toISOString();
    await supabase.from("abandoned_carts").update({
      status: "converted", converted_at: now, stripe_session_id: session.id, updated_at: now,
    }).eq("id", trackedCartId).eq("user_id", userId);
  }

  // ========================================
  // IDEMPOTENCY / DUPLICATE CHECK
  // ========================================

  const {
    data: existingOrder,
    error: existingOrderError,
  } = await supabase
    .from("orders")
    .select("id")
    .eq("stripe_session_id", session.id)
    .maybeSingle();

  if (existingOrderError) {
    console.error(
      "❌ EXISTING ORDER CHECK ERROR:",
      existingOrderError,
    );

    throwInternalError(
      event,
      "STRIPE EXISTING ORDER CHECK ERROR",
      existingOrderError,
      "Unable to process this payment confirmation.",
    );
  }

  if (existingOrder) {
    console.log(
      "⚠️ ORDER ALREADY EXISTS:",
      existingOrder.id,
    );
    await auditPaymentSecurity(event, "payment.webhook_replay", "success", { session_id: session.id, order_id: existingOrder.id, stripe_event_id: stripeEvent.id });

    return {
      received: true,
      duplicate: true,
      orderId: existingOrder.id,
    };
  }

  // ========================================
  // CUSTOMER + TOTAL
  // ========================================

  const customerEmail =
    session.customer_details?.email ||
    session.customer_email ||
    null;

  const customerName =
    session.metadata?.customer_name ||
    session.metadata?.shipping_name ||
    session.customer_details?.name ||
    null;

  // The customer selects a saved delivery address before Stripe Checkout.
  // create-checkout snapshots that exact address into Stripe metadata so the
  // webhook, emails and invoice do not depend on the address later being edited.
  const hasSavedShippingAddress = Boolean(
    session.metadata?.shipping_address_line_1 ||
      session.metadata?.shipping_postcode,
  );

  const shippingAddress = hasSavedShippingAddress
    ? {
        name: session.metadata?.shipping_name || customerName || null,
        line1: session.metadata?.shipping_address_line_1 || null,
        line2: session.metadata?.shipping_address_line_2 || null,
        city: session.metadata?.shipping_suburb || null,
        state: session.metadata?.shipping_state || null,
        postal_code: session.metadata?.shipping_postcode || null,
        country: session.metadata?.shipping_country || "AU",
      }
    : null;

  const total =
    Number(session.amount_total || 0) / 100;

  // ========================================
  // STRIPE LINE ITEMS
  // ========================================

  const lineItems = { data: await stripe.checkout.sessions.listLineItems(session.id, {
    limit: 100,
    expand: ["data.price.product"],
  }).autoPagingToArray({ limit: 1000 }) };

  console.log(
    "LINE ITEM COUNT:",
    lineItems.data.length,
  );

  if (lineItems.data.length === 0) {
    console.error("❌ STRIPE SESSION HAS NO LINE ITEMS");

    throw createError({
      statusCode: 500,
      statusMessage: "Stripe session contains no line items",
    });
  }

  // ========================================
  // CREATE ORDER
  // ========================================

  const orderPayload = {
      user_id: userId,
      stripe_session_id: session.id,
      customer_email: customerEmail,
      customer_name: customerName,
      total,
      status: "paid",
      shipping_name:
        session.metadata?.shipping_name || null,
      shipping_address_line_1:
        session.metadata?.shipping_address_line_1 || null,
      shipping_address_line_2:
        session.metadata?.shipping_address_line_2 || null,
      shipping_suburb:
        session.metadata?.shipping_suburb || null,
      shipping_state:
        session.metadata?.shipping_state || null,
      shipping_postcode:
        session.metadata?.shipping_postcode || null,
      shipping_country:
        session.metadata?.shipping_country || "AU",
      shipping_method:
        session.metadata?.shipping_method || null,
      shipping_service_code:
        session.metadata?.shipping_service_code || null,
      shipping_cost:
        Number(session.metadata?.shipping_cost || 0),
      processing_fee:
        Number(session.metadata?.processing_fee || 0),
    };
  const items: any[] = [];
  const paidQuoteId = Number(session.metadata?.quote_id || 0);
  if (Number.isSafeInteger(paidQuoteId) && paidQuoteId > 0) {
    const { data: quote, error } = await supabase.from("customer_quote_requests")
      .select("id,user_id,status,customer_quote_request_items(id,product_id,variant_id,product_name,variant_name,product_code,quantity,requested_price,quoted_price)")
      .eq("id", paidQuoteId).eq("user_id", userId).maybeSingle();
    if (error || !quote) throwInternalError(event, "PAID QUOTE LOOKUP", error || new Error("Quote missing"), "Unable to complete paid order.");
    for (const item of quote.customer_quote_request_items || []) {
      items.push({product_id: Number(item.product_id), variant_id: item.variant_id ? Number(item.variant_id) : null, product_name: item.variant_name ? item.product_name + " - " + item.variant_name : item.product_name, variant_name: item.variant_name || null, product_code: item.product_code || null, quantity: Number(item.quantity), price: Number(item.quoted_price ?? item.requested_price ?? 0), addons: []});
    }
  } else {
    for (const line of lineItems.data) {
      const product = line.price?.product;
      if (!product || typeof product === "string" || ("deleted" in product && product.deleted)) throw createError({statusCode: 500,statusMessage:"Missing Stripe product details"});
      const metadata = product.metadata;
      if (!metadata?.product_id) continue;
      const pid = Number(metadata.product_id);
      const vid = metadata.variant_id ? Number(metadata.variant_id) : null;
      const name = product.name || line.description || "Product";
      const ids = String(metadata.addon_option_ids || "").split(",").map(Number).filter(id => Number.isSafeInteger(id) && id > 0);
      let addons: any[] = [];
      if (ids.length) {
        const {data, error} = await supabase.from("product_addon_options").select("id,name,price,group_id,product_addon_groups!inner(name,product_id)").in("id",ids);
        if (error) throwInternalError(event,"ADDON LOOKUP",error,"Unable to complete paid order.");
        addons = (data || []).filter((a:any)=>Number(a.product_addon_groups?.product_id)===pid).map((a:any)=>({addon_option_id:a.id,addon_group_name:a.product_addon_groups?.name || "Add-on",addon_name:a.name,price:Number(a.price || 0)}));
        if (addons.length !== new Set(ids).size) throw createError({statusCode:500,statusMessage:"Purchased add-on unavailable"});
      }
      items.push({product_id:pid,variant_id:vid,product_name:name,variant_name:vid ? name.split(" - ")[1]?.split(" + ")[0] || null : null,product_code:metadata.product_code || null,quantity:Number(line.quantity),price:Number(line.price?.unit_amount || 0)/100,addons});
    }
  }
  const {data: processed,error: processError} = await supabase.rpc("kc_process_stripe_order",{p_order:orderPayload,p_items:items,p_quote_id:paidQuoteId > 0 ? paidQuoteId : null});
  if (processError || !processed?.order_id) throwInternalError(event,"ATOMIC STRIPE ORDER",processError || new Error("Missing order ID"),"Unable to complete paid order.");
  const order = {id:processed.order_id};
  if (processed.duplicate) {
    await auditPaymentSecurity(event,"payment.webhook_replay","success",{session_id:session.id,order_id:order.id,stripe_event_id:stripeEvent.id});
    return {received:true,duplicate:true,orderId:order.id};
  }

  // ========================================
  // ACCOUNTING — PAID SALES INVOICE + JOURNAL
  // ========================================
  // Accounting must never make Stripe retry an otherwise successful paid order.
  try {
    const accountingInvoice = await postPaidOrderToAccounting(Number(order.id));
    console.log("✅ ACCOUNTING INVOICE POSTED:", accountingInvoice?.invoice_number || accountingInvoice?.id);
  } catch (accountingError: any) {
    console.error("❌ ACCOUNTING POSTING ERROR:", accountingError?.message || accountingError);
  }

  // ========================================
  // CUSTOMER ORDER CONFIRMATION EMAIL
  // ========================================

  let confirmationEmailSent = false;

  if (customerEmail) {
    try {
      const { data: savedItems, error: savedItemsError } = await supabase
        .from("order_items")
        .select("product_name, quantity, price")
        .eq("order_id", order.id)
        .order("id", { ascending: true });

      if (savedItemsError) {
        throw savedItemsError;
      }

      const emailResult = await sendOrderEmails({
        id: order.id,
        customer_email: customerEmail,
        customer_name: customerName,
        total,
        shipping_method: session.metadata?.shipping_method || null,
        shipping_service_code: session.metadata?.shipping_service_code || null,
        shipping_postcode: session.metadata?.shipping_postcode || null,
        shipping_cost: Number(session.metadata?.shipping_cost || 0),
        processing_fee: Number(session.metadata?.processing_fee || 0),
        shipping_address: shippingAddress,
        paid_at: new Date(),
        items: (savedItems || []).map((item: any) => ({
          product_name: item.product_name || "Product",
          quantity: Number(item.quantity || 0),
          price: Number(item.price || 0),
        })),
      });

      confirmationEmailSent = emailResult.customerSent;
      console.log("✅ CUSTOMER ORDER EMAIL SENT");
      console.log("✅ SELLER ORDER EMAIL SENT:", emailResult.sellerSent);
    } catch (emailError: any) {
      // The order/payment must remain successful even if email delivery fails.
      // Logging the error avoids Stripe repeatedly re-processing a paid order.
      console.error(
        "❌ ORDER CONFIRMATION EMAIL ERROR:",
        emailError?.message || emailError,
      );
    }
  } else {
    console.warn("⚠️ ORDER HAS NO CUSTOMER EMAIL; CONFIRMATION NOT SENT");
  }

  console.log("=================================");
  console.log("🎉 WEBHOOK COMPLETE");
  console.log("ORDER ID:", order.id);
  console.log("SESSION ID:", session.id);
  console.log("EMAIL SENT:", confirmationEmailSent);
  console.log("=================================");

  await auditPaymentSecurity(event, "payment.order_completed", "success", { session_id: session.id, order_id: order.id, stripe_event_id: stripeEvent.id, amount_cents: actualAmountCents, checkout_kind: checkoutKind });

  return {
    received: true,
    orderId: order.id,
    confirmationEmailSent,
  };
});
