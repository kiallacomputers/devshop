import { getAdminSupabase, requireSuperAdmin } from "~~/server/utils/adminAuth";
import { reconcileStripeRefund } from "~~/server/utils/stripeRefundAccounting";

export default defineEventHandler(async event => {
 await requireSuperAdmin(event);
 setHeader(event,"Cache-Control","no-store");
 const config=useRuntimeConfig();
 const url=String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/,"");
 const key=String(process.env.STRIPE_SECRET_KEY || config.stripeSecretKey || "").trim();
 if(url!=="https://jwnpjwgjmufxipttjqdp.supabase.co" || !/^(sk|rk)_test_\S+$/.test(key)) throw createError({statusCode:503,statusMessage:"Sandbox isolation check failed"});
 const body=await readBody(event);
 const id=body?.order_id, cents=body?.amount_cents, requestId=body?.request_id;
 if(!Number.isSafeInteger(id)||id<=0||!Number.isSafeInteger(cents)||cents<=0||typeof requestId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)) throw createError({statusCode:400,statusMessage:"Invalid refund request"});
 const db=getAdminSupabase();
 const {data:order,error}=await db.from("orders").select("id,total,stripe_session_id,status").eq("id",id).single();
 if(error||!order||order.status!=="paid"||!order.stripe_session_id?.startsWith("cs_test_")) throw createError({statusCode:409,statusMessage:"Eligible sandbox paid order not found"});
 const {data:invoice,error:invoiceError}=await db.from("accounting_invoices").select("id,total,paid_amount,status").eq("order_id",id).single();
 if(invoiceError||!invoice||invoice.status!=="paid"||cents>Math.round(Math.min(Number(invoice.total),Number(invoice.paid_amount))*100)) throw createError({statusCode:409,statusMessage:"Paid invoice unavailable or amount exceeds payment"});
 const { default: Stripe } = await import("stripe");
 const stripe=new Stripe(key);
 const session=await stripe.checkout.sessions.retrieve(order.stripe_session_id);
 const intentId=typeof session.payment_intent==="string"?session.payment_intent:session.payment_intent?.id;
 if(session.livemode!==false||session.payment_status!=="paid"||session.currency!=="aud"||!intentId||session.amount_total!==Math.round(Number(order.total)*100)) throw createError({statusCode:409,statusMessage:"Stripe payment mismatch"});
 const intent=await stripe.paymentIntents.retrieve(intentId);
 if(intent.livemode!==false||intent.status!=="succeeded"||intent.currency!=="aud"||intent.amount_received!==session.amount_total||cents>intent.amount_received) throw createError({statusCode:409,statusMessage:"Invalid refund payment"});
 // Stripe atomically enforces the remaining refundable balance, including concurrent refunds.
 // Do not pre-reject based on current remaining balance: a retry of an already successful
 // request must reach Stripe with the same idempotency key.
 const {data:reservation,error:reserveError}=await db.rpc("reserve_refund_request",{p_request:requestId,p_order:id,p_cents:cents});
 if(reserveError||!reservation)throw createError({statusCode:409,statusMessage:"Unresolved refund request exists; reconcile before proceeding"});
 if(!reservation.stripe_refund_id && Date.now()-Date.parse(reservation.created_at)>20*3600*1000)throw createError({statusCode:409,statusMessage:"Refund request expired; manual reconciliation required"});
 const refund=reservation.stripe_refund_id ? await stripe.refunds.retrieve(reservation.stripe_refund_id) : await stripe.refunds.create({payment_intent:intentId,amount:cents,metadata:{order_id:String(id),request_id:requestId}},{idempotencyKey:"devkc-refund-"+id+"-"+requestId});
 const {error:saveError}=await db.from("accounting_refund_requests").update({stripe_refund_id:refund.id,status:refund.status}).eq("request_id",requestId);
 if(saveError)throw createError({statusCode:503,statusMessage:"Refund outcome requires reconciliation"});
 let accounting="pending";
 if(refund.status==="succeeded"){
  try{await reconcileStripeRefund(stripe,refund.id);accounting="posted";}catch{accounting="requires_reconciliation";}
 }
 await db.from("accounting_refund_requests").update({accounting}).eq("request_id",requestId);
 return {refund_id:refund.id,status:refund.status,amount_cents:refund.amount,accounting};
});
