import {deliverForPart} from '~~/server/utils/creditDelivery'
import type Stripe from "stripe";
import { getAdminSupabase } from "~~/server/utils/adminAuth";

// Reporting is best-effort. It must never cause a second refund or overwrite accounting confirmation.
export async function reportStripeProgress(id:string,session:string,cents:number,state:string,reference?:string){
 try{
  const stripe_state=['submitting','pending','requires_action','failed','canceled','succeeded'].includes(state)?state:'unknown'
  let query=getAdminSupabase().from('product_credit_parts').update({
   stripe_state,stripe_updated_at:new Date().toISOString(),...(reference?{stripe_reference:reference}:{})
  }).eq('id',id).eq('session_id',session).eq('method','Stripe').eq('cents',cents).is('confirmation',null)
  if(!reference)query=query.is('stripe_reference',null)
  else if(stripe_state==='pending')query=query.or('stripe_state.is.null,stripe_state.in.(submitting,pending,unknown)')
  const {error}=await query
  if(error) console.warn('Stripe progress unavailable')
 }catch{console.warn('Stripe progress unavailable')}
}

export async function reconcileStripeRefund(stripe: Stripe, refundId: string) {
 const refund = await stripe.refunds.retrieve(refundId);
 if (refund.status !== "succeeded" && !refund.metadata?.credit_part) return {received:true, ignored:true, reason:"Refund not succeeded"};
 if (refund.currency !== "aud" || !Number.isSafeInteger(refund.amount) || refund.amount <= 0) throw createError({statusCode:400,statusMessage:"Invalid refund amount or currency"});
 const intentId = typeof refund.payment_intent === "string" ? refund.payment_intent : refund.payment_intent?.id;
 if (!intentId) throw createError({statusCode:503,statusMessage:"Refund payment intent missing"});
 const intent = await stripe.paymentIntents.retrieve(intentId);
 if (intent.livemode !== false || intent.currency !== "aud" || intent.status !== "succeeded") throw createError({statusCode:400,statusMessage:"Invalid sandbox refund payment"});
 const sessions = await stripe.checkout.sessions.list({payment_intent:intentId,limit:2});
 if (sessions.data.length !== 1 || sessions.has_more) throw createError({statusCode:503,statusMessage:"Refund checkout session could not be uniquely identified"});
 const session = sessions.data[0]!;
 if (session.livemode !== false || session.payment_status !== "paid" || session.currency !== "aud" || !session.id.startsWith("cs_test_") || session.amount_total !== intent.amount_received) throw createError({statusCode:400,statusMessage:"Invalid sandbox refund checkout"});
 const db=getAdminSupabase();
 const part=refund.metadata?.credit_part;
 if(part){
  if((refund as any).livemode===true||!session.id.startsWith('cs_test_'))throw createError({statusCode:409,statusMessage:'Invalid credit source'});
  if(refund.status!=='succeeded'){
   await reportStripeProgress(part,session.id,refund.amount,refund.status||'unknown',refund.id)
   return {received:true,ignored:true,reason:'Refund not succeeded'}
  }
  const {data:posted,error}=await db.rpc('confirm_product_credit',{p_part:part,p_reference:refund.id,p_actor:null,p_session:session.id,p_cents:refund.amount});
  if(error)throw createError({statusCode:503,statusMessage:'Credit requires reconciliation',cause:error});
  if(posted)await deliverForPart(part)
  return {received:true,refundRecorded:true};
 }
 const {data:order,error}=await db.from("orders").select("id,total").eq("stripe_session_id",session.id).maybeSingle();
 if(error || !order) throw createError({statusCode:503,statusMessage:"Refund order not available"});
 if(Math.round(Number(order.total)*100)!==session.amount_total) throw createError({statusCode:409,statusMessage:"Refund order amount mismatch"});
 const {data,error:postingError}=await db.rpc("post_verified_stripe_refund",{p_order_id:order.id,p_refund_id:refund.id,p_amount:refund.amount/100,p_date:new Date(refund.created*1000).toISOString().slice(0,10)});
 if(postingError || !data) throw createError({statusCode:503,statusMessage:"Refund accounting posting failed",cause:postingError});
 const requestId=refund.metadata?.request_id;
 if(requestId && /^[0-9a-f-]{36}$/i.test(requestId)){
  const {error:trackingError}=await db.from("accounting_refund_requests").update({stripe_refund_id:refund.id,status:"succeeded",accounting:"posted"}).eq("request_id",requestId).eq("order_id",order.id).eq("amount_cents",refund.amount);
  if(trackingError)throw createError({statusCode:503,statusMessage:"Refund tracking update failed"});
 }
 return {received:true,refundRecorded:true};
}
