import {hasPrimary} from '~~/shared/primaryAddress.mjs'
import {networkStep} from '~~/server/utils/shopNetwork'
import {address} from "~~/shared/shopAccess.mjs";
import {validPayToAmount} from "~~/shared/payto.mjs";
import { enforceRateLimit } from "~~/server/utils/rateLimit";
import type StripeTypes from "stripe";
import { getAdminSupabase } from "~~/server/utils/adminAuth";
import { requireRequestUser } from "~~/server/utils/requestUser";
import { getSiteOrigin } from "~~/server/utils/siteUrl";
import { accountingDelivery, calculateFreightOptions, getStorePickupOption } from "~~/server/utils/freight";
import {
  loadProtectedPrices, priceFromMap, storedCustomerPrice, 
  calculateVariantCustomerPrice,
  getPricingLevelForUser,
  getStandardPricingLevel,

} from "~~/server/utils/customerPricing";
import { throwInternalError } from "~~/server/utils/internalError";
import { rejectOversizedContentLength, requireArray, requireObjectBody } from "~~/server/utils/inputValidation";
import { writeSecurityAudit } from "~~/server/utils/securityAudit";

const text = (value: unknown) => String(value ?? "").trim();


export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, {
    bucket: "checkout-create",
    max: 20,
    windowSeconds: 600,
  });

  const user: any = await requireRequestUser(event);
  await networkStep(event,user.id,'Checkout attempt')
  const userId = String(user.id || "");
  const {data:primaryRows,error:primaryError}=await getAdminSupabase()
    .from('customer_addresses')
    .select('is_primary,full_name,address_line_1,suburb,state,postcode,country')
    .eq('user_id',userId).eq('is_primary',true)
  if (primaryError) throw createError({statusCode:503,statusMessage:'Unable to verify your primary address. Please try again.'})
  if (!hasPrimary(primaryRows || [])) throw createError({statusCode:409,statusMessage:'Please set a complete primary Australian address in My Account before checkout.'})

  rejectOversizedContentLength(event, 128 * 1024);
  const body = requireObjectBody(await readBody(event));
  const cartItems = requireArray(body.items, "Cart", 100);

  if (cartItems.length === 0) {
    throw createError({ statusCode: 400, statusMessage: "Cart is empty" });
  }

  const fulfilmentMethod = text(body?.fulfilmentMethod).toLowerCase() === "pickup" ? "pickup" : "delivery";
  const addressId = text(body?.addressId);
  if (fulfilmentMethod === "delivery" && !addressId) {
    throw createError({ statusCode: 400, statusMessage: "Please choose a delivery address." });
  }

  const requestedItems = cartItems.map((item: any) => ({
    id: Number(item?.id),
    variantId: item?.variantId == null ? null : Number(item.variantId),
    quantity: Number(item?.quantity),
    addonOptionIds: Array.isArray(item?.addonOptionIds)
      ? [...new Set(item.addonOptionIds.map((id:any) => Number(id)).filter((id:number) => Number.isInteger(id) && id > 0))]
      : [],
  }));

  if (requestedItems.some((item: any) => !Number.isInteger(item.id) || item.id <= 0 || (item.variantId !== null && (!Number.isInteger(item.variantId) || item.variantId <= 0)) || !Number.isInteger(item.quantity) || item.quantity <= 0 || item.quantity > 100)) {
    throw createError({ statusCode: 400, statusMessage: "Invalid cart item" });
  }

  const quantities = new Map<string, number>();
  for (const item of requestedItems) {
    const addonKey = [...item.addonOptionIds].sort((a:number,b:number)=>a-b).join(",");
    const key = `${item.id}:${item.variantId ?? "base"}:${addonKey}`;
    quantities.set(key, (quantities.get(key) || 0) + item.quantity);
  }

  const supabase = getAdminSupabase();
  async function recordNetwork(session_ref:string) {
    const ip=address(getHeader(event,'x-kc-edge-ip'))
    const country=getHeader(event,'x-kc-edge-country') || 'ZZ'
    try {
      if (!ip) throw Error()
      const {error}=await supabase.from('shop_checkout_ips').insert({session_ref,ip,country})
      if(error && error.code!=='23505') throw Error()
    } catch {
      // Never trigger a duplicate order or payment over an audit failure.
      console.error('Shop checkout network audit failed')
    }
  }
  const [methods,validation]=await Promise.all([accountingDelivery(),supabase.rpc("dev_validate_store")])
  if(validation.error||!validation.data?.stamp||validation.data.skipped>0)throw createError({statusCode:503,statusMessage:"Unable to confirm products with Accounting. Please try again."})
  const processingFee=0;
  const eft=body.method==="eft"
  if(eft?!methods?.eft_enabled:body.method!=="payto"||!methods?.payto_enabled)throw createError({statusCode:409,statusMessage:"Payment method unavailable"})
  const eftItems:any[]=[]

  // Always read the selected delivery address from the database for delivery orders.
  // Store pickup uses the administrator-configured pickup location instead.
  let address: any = null;
  let postcode = "";
  let pickupOption: any = null;

  if (fulfilmentMethod === "delivery") {
    const { data: savedAddress, error: addressError } = await supabase
      .from("customer_addresses")
      .select("id, user_id, label, full_name, address_line_1, address_line_2, suburb, state, postcode, country, phone, is_primary")
      .eq("id", addressId)
      .eq("user_id", userId)
      .maybeSingle();

    if (addressError) {
      throwInternalError(event, "CHECKOUT ADDRESS LOOKUP ERROR", addressError, "Unable to load the selected delivery address.");
    }

    if (!savedAddress) {
      throw createError({ statusCode: 400, statusMessage: "The selected delivery address could not be found. Please choose it again." });
    }

    address = savedAddress;
    postcode = text(address.postcode);
    if (!/^\d{4}$/.test(postcode)) {
      throw createError({ statusCode: 400, statusMessage: "The selected delivery address has an invalid postcode." });
    }
  } else {
    pickupOption = await getStorePickupOption();
    if (!pickupOption.enabled) {
      throw createError({ statusCode: 400, statusMessage: "Pickup in store is currently unavailable." });
    }
  }

  const productIds = [...new Set(requestedItems.map((item: any) => item.id))];
  const { data: products, error: productError } = await supabase
    .from("products")
    .select("id, name, price, buy_price_ex_gst, pricing_level_markup_override_percent, stock, active, has_variants, product_code")
    .in("id", productIds);

  if (productError) {
    throwInternalError(event, "CHECKOUT PRODUCT LOOKUP ERROR", productError, "Unable to load your cart products.");
  }

  if (!products || products.length !== productIds.length) {
    throw createError({ statusCode: 400, statusMessage: "One or more products in your cart no longer exist" });
  }

  const [pricingLevel, standardPricingLevel] = await Promise.all([
    getPricingLevelForUser(userId),
    getStandardPricingLevel(),
  ]);

  const lineItems: StripeTypes.Checkout.SessionCreateParams.LineItem[] = [];

  const protectedPrices = await loadProtectedPrices(products,pricingLevel);
  const variantIds = requestedItems.map((item: any) => item.variantId).filter((id: any) => Number.isInteger(id));
  const { data: variants, error: variantError } = variantIds.length
    ? await supabase.from("product_variants").select("id,product_id,name,product_code,price,stock,active").in("id", variantIds)
    : { data: [], error: null };
  if (variantError) throwInternalError(event, "CHECKOUT VARIANT LOOKUP ERROR", variantError, "Unable to load product options.");
  const variantMap = new Map((variants || []).map((v: any) => [Number(v.id), v]));

  const allAddonOptionIds = [...new Set(requestedItems.flatMap((item:any) => item.addonOptionIds))];
  const { data: addonOptions, error: addonError } = allAddonOptionIds.length
    ? await supabase
        .from("product_addon_options")
        .select("id,name,price,active,group_id,product_addon_groups!inner(id,product_id,name,selection_type,required,active)")
        .in("id", allAddonOptionIds)
    : { data: [], error: null };
  if (addonError) throwInternalError(event, "CHECKOUT ADD-ON LOOKUP ERROR", addonError, "Unable to validate product add-ons.");
  const addonMap = new Map((addonOptions || []).map((option:any) => [Number(option.id), option]));

  const productAddonGroupIds = [...new Set((addonOptions || []).map((option:any) => Number((option.product_addon_groups as any)?.id)).filter(Number.isInteger))];

  for (const item of requestedItems) {
    const product: any = products.find((p: any) => Number(p.id) === item.id);
    if (!product) throw createError({ statusCode: 400, statusMessage: "A product in your cart no longer exists" });
    const quantity = item.quantity;
    const variant: any = item.variantId ? variantMap.get(Number(item.variantId)) : null;

    if (product.has_variants && (!variant || Number(variant.product_id) !== Number(product.id))) {
      throw createError({ statusCode: 400, statusMessage: `Please choose a valid option for ${product.name}` });
    }
    if (!product.has_variants && item.variantId) throw createError({ statusCode: 400, statusMessage: `Invalid option for ${product.name}` });

    const sellable: any = variant || product;
    const stock = Number(sellable.stock);

    // Customer pricing is always recalculated server-side. The browser/cart
    // cannot choose or submit its own price.
    if(!protectedPrices.has(Number(product.id)))throw createError({statusCode:409,statusMessage:'An item is no longer available. Refresh your cart.'})
    const baseCustomerPrice = priceFromMap(protectedPrices,product);
    const price = variant
      ? calculateVariantCustomerPrice({
          baseCustomerPrice,
          storedBasePrice: product.price,
          variantPrice: variant.price,
        })
      : baseCustomerPrice;
    if (product.active === false || variant?.active === false) throw createError({ statusCode: 400, statusMessage: `${product.name} is no longer available` });
    if (!Number.isFinite(price) || price <= 0) throw createError({ statusCode: 400, statusMessage: `Invalid price for ${product.name}` });
    // Back orders are allowed. Stock may be zero or lower than the requested
    // quantity; the paid order is still accepted and stock is clamped to zero
    // by the webhook after purchase.

    const selectedAddons = item.addonOptionIds.map((id:number) => addonMap.get(id)).filter(Boolean) as any[];
    if (selectedAddons.length !== item.addonOptionIds.length) {
      throw createError({ statusCode: 400, statusMessage: `One or more add-ons for ${product.name} are no longer available` });
    }
    if (selectedAddons.some((option:any) =>
      option.active === false ||
      option.product_addon_groups?.active === false ||
      Number(option.product_addon_groups?.product_id) !== Number(product.id)
    )) {
      throw createError({ statusCode: 400, statusMessage: `Invalid add-on selection for ${product.name}` });
    }

    const { data: requiredGroups, error: requiredError } = await supabase
      .from("product_addon_groups")
      .select("id,name,selection_type,required,active,product_addon_options(id,active)")
      .eq("product_id", product.id)
      .eq("active", true);
    if (requiredError) throwInternalError(event, "CHECKOUT REQUIRED ADD-ON ERROR", requiredError, "Unable to validate required add-ons.");

    for (const group of requiredGroups || []) {
      const chosenInGroup = selectedAddons.filter((option:any) => Number(option.group_id) === Number(group.id));
      if (group.required && chosenInGroup.length === 0) {
        throw createError({ statusCode: 400, statusMessage: `Please choose an option for ${group.name}` });
      }
      if (group.selection_type === "single" && chosenInGroup.length > 1) {
        throw createError({ statusCode: 400, statusMessage: `Please choose only one option for ${group.name}` });
      }
    }

    const addonTotal = selectedAddons.reduce((sum:number, option:any) => sum + Number(option.price || 0), 0);
    const configuredPrice = price + addonTotal;
    const addonNames = selectedAddons.map((option:any) => `${option.product_addon_groups?.name}: ${option.name}`);
    const displayName = variant ? `${product.name} - ${variant.name}` : product.name;

    if(eft)eftItems.push({product_id:item.id,variant_id:item.variantId,product_name:displayName,variant_name:variant?.name,product_code:variant?.product_code||product.product_code,price:Math.round(configuredPrice*100)/100,quantity,addons:selectedAddons.map(o=>({addon_option_id:o.id,addon_group_name:o.product_addon_groups?.name||"Add-on",addon_name:o.name,price:o.price}))})
    lineItems.push({
      price_data: {
        currency: "aud",
        product_data: {
          name: addonNames.length ? `${displayName} + ${addonNames.join(", ")}` : displayName,
          metadata: {
            product_id: String(product.id),
            variant_id: variant ? String(variant.id) : "",
            product_code: variant?.product_code || product.product_code || "",
            addon_option_ids: selectedAddons.map((option:any) => option.id).join(","),
          },
        },
        unit_amount: Math.round(configuredPrice * 100),
      },
      quantity,
    });
  }

  const requestedServiceCode = text(body?.shippingServiceCode);
  let selectedRate: { code: string; name: string; price: number; free: boolean };

  if (fulfilmentMethod === "pickup") {
    if (requestedServiceCode && requestedServiceCode !== "STORE_PICKUP") {
      throw createError({ statusCode: 400, statusMessage: "Invalid pickup option." });
    }
    selectedRate = { code: "STORE_PICKUP", name: pickupOption.name, price: 0, free: true };
  } else {
    // Recalculate freight server-side using the postcode from the selected saved address.
    const freight = await calculateFreightOptions({ items: requestedItems, postcode });
    const matchedRate = freight.rates.find((rate) => rate.code === requestedServiceCode);
    if (!matchedRate) {
      throw createError({
        statusCode: 400,
        statusMessage: "The selected delivery service is no longer available. Please recalculate delivery.",
      });
    }
    selectedRate = matchedRate;
  }

  if (selectedRate.price > 0) {
    lineItems.push({
      price_data: {
        currency: "aud",
        product_data: {
          name: `Delivery - ${selectedRate.name}`,
          metadata: { shipping_service_code: selectedRate.code },
        },
        unit_amount: Math.round(selectedRate.price * 100),
      },
      quantity: 1,
    });
  }

  if (processingFee > 0) {
    lineItems.push({
      price_data: {
        currency: "aud",
        product_data: { name: "Processing Fee" },
        unit_amount: Math.round(processingFee * 100),
      },
      quantity: 1,
    });
  }

  const expectedAmountCents = lineItems.reduce((sum, item: any) => {
    const unitAmount = Number(item?.price_data?.unit_amount || 0);
    const quantity = Number(item?.quantity || 0);
    return sum + (unitAmount * quantity);
  }, 0);

  if (!Number.isInteger(expectedAmountCents) || expectedAmountCents <= 0) {
    await writeSecurityAudit(event, { action: "payment.checkout_rejected", severity: "warning", outcome: "denied", actorId: userId, actorEmail: user.email || null, details: { reason: "invalid_server_total" } });
    throw createError({ statusCode: 400, statusMessage: "The checkout total is invalid." });
  }

  const siteOrigin = getSiteOrigin(event);

  // Link this Stripe checkout to the customer's currently tracked cart so a
  // successful payment can mark it converted.
  const { data: trackedCart } = await supabase
    .from("abandoned_carts")
    .select("id")
    .eq("user_id", userId)
    .in("status", ["active", "abandoned", "recovered"])
    .maybeSingle();

  // Snapshot the chosen address into Stripe metadata so the paid order retains
  // the exact delivery destination even if the customer later edits My Account.
  const orderInfo={
      user_id: userId,
      fulfilment_method: fulfilmentMethod,
      shipping_address_id: fulfilmentMethod === "delivery" ? String(address.id) : "",
      shipping_label: fulfilmentMethod === "delivery" ? text(address.label) : "Store Pickup",
      customer_name: fulfilmentMethod === "delivery"
        ? text(address.full_name)
        : text(user?.user_metadata?.full_name || user?.user_metadata?.name || user.email),
      shipping_name: fulfilmentMethod === "delivery"
        ? text(address.full_name)
        : text(pickupOption.name),
      shipping_address_line_1: fulfilmentMethod === "delivery" ? text(address.address_line_1) : text(pickupOption.addressLine1),
      shipping_address_line_2: fulfilmentMethod === "delivery" ? text(address.address_line_2) : text(pickupOption.addressLine2),
      shipping_suburb: fulfilmentMethod === "delivery" ? text(address.suburb) : text(pickupOption.suburb),
      shipping_state: fulfilmentMethod === "delivery" ? text(address.state) : text(pickupOption.state),
      shipping_postcode: fulfilmentMethod === "delivery" ? postcode : text(pickupOption.postcode),
      shipping_country: "AU",
      shipping_phone: fulfilmentMethod === "delivery" ? text(address.phone) : "",
      pickup_name: fulfilmentMethod === "pickup" ? text(pickupOption.name) : "",
      pickup_instructions: fulfilmentMethod === "pickup" ? text(pickupOption.instructions) : "",
      shipping_service_code: selectedRate.code,
      shipping_method: selectedRate.name,
      shipping_cost: selectedRate.price.toFixed(2),
      processing_fee: processingFee.toFixed(2),
      pricing_level: pricingLevel.key,
      pricing_level_name: pricingLevel.name,
      abandoned_cart_id: trackedCart?.id ? String(trackedCart.id) : "",
      checkout_kind: "store",payment_rail:eft?"eft":"payto",
      expected_amount_cents: String(expectedAmountCents),
    }
  if(body.expectedCents!==expectedAmountCents||body.freightCents!==Math.round(selectedRate.price*100))
    throw createError({statusCode:409,statusMessage:"Prices or delivery have changed. Refresh the cart and check the total before paying."})
  if(eft){
   const request=String(body.requestId||'')
   if(!/^[a-f0-9-]{36}$/.test(request))throw createError({statusCode:400})
   const {createHash}=await import('node:crypto')
   const reference='KC-'+createHash('sha256').update(JSON.stringify([userId,request,eftItems,expectedAmountCents,orderInfo])).digest('hex').slice(0,12).toUpperCase()
   const {data,error}=await supabase.rpc("dev_record_order",{p_order:{...orderInfo,customer_email:user.email,total:expectedAmountCents/100,stripe_session_id:'eft:'+reference},p_items:eftItems,p_quote_id:null,p_method:'EFT',p_reference:reference})
   if(error||!data?.order_id)throw createError({statusCode:503,statusMessage:'Unable to record EFT order'})
   await recordNetwork('eft:'+reference)
   return {reference,orderId:data.order_id,total:expectedAmountCents/100}
  }
  if(!validPayToAmount(expectedAmountCents))throw createError({statusCode:400,statusMessage:"PayTo accepts $0.50 to $10,000. Please choose EFT or contact us."});
  const stripeSecretKey=String(process.env.STRIPE_SECRET_KEY||useRuntimeConfig().stripeSecretKey||'').trim()
  if(!/^(sk|rk)_test_\S+$/.test(stripeSecretKey))throw createError({statusCode:503})
  const {default:Stripe}=await import("stripe")
  const stripe=new Stripe(stripeSecretKey)
  let session: StripeTypes.Checkout.Session;

  try {
    session = await stripe.checkout.sessions.create({
    mode: "payment",payment_method_types:["payto"],
    line_items: lineItems,
    client_reference_id: userId,
    metadata: orderInfo,
    customer_email: user.email || undefined,
    success_url: `${siteOrigin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${siteOrigin}/shoppingcart`,
    // The delivery address has already been selected on the Kialla Computers
    // site, so Stripe only collects billing details if the payment method needs them.
    billing_address_collection: "auto",
    });
  } catch (error) {
    const stripeError = error instanceof Stripe.errors.StripeError ? error : null;
    await writeSecurityAudit(event, {
      action: "payment.checkout_session_failed",
      outcome: "failure",
      severity: "warning",
      actorId: userId,
      details: {
        stripeErrorType: stripeError?.type || null,
        stripeErrorCode: stripeError?.code || null,
        stripeErrorParam: stripeError?.param || null,
      },
    });
    throwInternalError(
      event,
      "STRIPE CHECKOUT SESSION ERROR",
      error,
      "We could not start the secure payment checkout. Please try again.",
    );
  }

  if (!session.url) {
    throwInternalError(
      event,
      "STRIPE CHECKOUT SESSION URL MISSING",
      new Error("Stripe Checkout session did not return a URL"),
      "We could not start the secure payment checkout. Please try again.",
    );
  }

  await recordNetwork(session.id)
  return { url: session.url, sessionId: session.id };
});
