import Stripe from "stripe"
import { getAdminSupabase } from "~~/server/utils/adminAuth";
export async function recordCustomerPayment(input:{invoiceId:number,amount:number,paymentDate?:string,paymentMethod?:string,reference?:string,notes?:string,userId?:string}){
 const db=getAdminSupabase()
 // Expiry webhooks may be disabled. Confirm expiry with Stripe before freeing the balance.
 const {data:pending,error:lookupError}=await db.from("invoice_checkout_attempts")
   .select("id,session_id,expires").eq("invoice_id",input.invoiceId).eq("active",true).maybeSingle()
 if(lookupError) throw new Error("Cannot check outstanding card payments.")
 if(pending?.session_id && Number(pending.expires)*1000<=Date.now()){
   const key=String(process.env.STRIPE_SECRET_KEY||useRuntimeConfig().stripeSecretKey||"").trim()
   if(!/^(sk|rk)_test_\S+$/.test(key)) throw new Error("Cannot verify test payment status.")
   const session=await new Stripe(key).checkout.sessions.retrieve(pending.session_id)
   if(session.livemode===false && session.status==="expired" && session.metadata?.attempt_id===pending.id)
     await db.from("invoice_checkout_attempts").update({active:false}).eq("id",pending.id).eq("active",true)
 }
 const {data,error}=await db.rpc("post_invoice_receipt",{
   p_invoice:input.invoiceId,p_cents:Math.round((input.amount+Number.EPSILON)*100),
   p_date:input.paymentDate||new Date().toISOString().slice(0,10),
   p_method:input.paymentMethod?.trim()||"Bank Transfer",p_reference:input.reference?.trim()||null,
   p_notes:input.notes?.trim()||null,p_user:input.userId||null
 })
 if(error) throw new Error(error.message)
 return data
}