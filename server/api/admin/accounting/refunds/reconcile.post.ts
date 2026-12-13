import {requireSuperAdmin} from "~~/server/utils/adminAuth";
import {reconcileStripeRefund} from "~~/server/utils/stripeRefundAccounting";
export default defineEventHandler(async event=>{
 await requireSuperAdmin(event);setHeader(event,"Cache-Control","no-store");
 const key=String(process.env.STRIPE_SECRET_KEY||useRuntimeConfig().stripeSecretKey||"").trim();
 if(process.env.SUPABASE_URL!=="https://jwnpjwgjmufxipttjqdp.supabase.co"||!/^(sk|rk)_test_\S+$/.test(key))throw createError({statusCode:503,statusMessage:"Sandbox isolation check failed"});
 const body=await readBody(event);if(typeof body?.refund_id!=="string"||!/^re_[a-zA-Z0-9]+$/.test(body.refund_id))throw createError({statusCode:400,statusMessage:"Invalid refund ID"});
 const { default: Stripe } = await import("stripe");
 return reconcileStripeRefund(new Stripe(key),body.refund_id);
});