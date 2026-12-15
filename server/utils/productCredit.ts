import { getAdminSupabase } from "~~/server/utils/adminAuth"
import { reconcileStripeRefund, reportStripeProgress } from "~~/server/utils/stripeRefundAccounting"

export function assertRefundSandbox(){
 if (String(process.env.SUPABASE_URL||'').replace(/\/+$/,'')!=='https://jwnpjwgjmufxipttjqdp.supabase.co')
   throw createError({statusCode:503,statusMessage:'Sandbox only'})
}
export function checked(result:any){
 if(result.error || result.data==null) throw createError({statusCode:409,statusMessage:'Refund records changed or unavailable. Reload and check history.'})
 return result.data
}
export async function cardRefund(part:any,created:string,checkOnly=false){
 const key=String(process.env.STRIPE_SECRET_KEY||useRuntimeConfig().stripeSecretKey||'').trim()
 const stop=(message:string):never=>{throw createError({statusCode:409,statusMessage:message})}
 if(!/^(sk|rk)_test_\S+$/.test(key)||!part.session_id?.startsWith('cs_test_'))return stop('Test payment required')
 const {default:Stripe}=await import('stripe')
 const stripe=new Stripe(key)
 const session=await stripe.checkout.sessions.retrieve(part.session_id)
 const pid=typeof session.payment_intent==='string'?session.payment_intent:session.payment_intent?.id
 if(!pid||session.livemode!==false||session.currency!=='aud'||session.payment_status!=='paid'||session.amount_total!==part.original_cents||
   (part.source.startsWith('receipt-')&&pid!==part.original_ref))return stop('Original Stripe payment mismatch')
 const intent=await stripe.paymentIntents.retrieve(pid,{expand:['latest_charge']})
 const charge=intent.latest_charge
 if(intent.livemode!==false||intent.status!=='succeeded'||intent.amount_received!==part.original_cents||intent.currency!=='aud'||
   !charge||typeof charge==='string'||!charge.paid||!charge.captured||charge.livemode!==false)return stop('Original charge unavailable')
 const previous=await stripe.refunds.list({payment_intent:pid,limit:100}).autoPagingToArray({limit:1000})
 if(previous.length>=1000)return stop('Review Stripe refund history')
 let refund=previous.find(r=>r.metadata?.credit_part===part.id)
 if(!refund){
   if(checkOnly || part.stripe_reference)return stop('No matching Stripe refund found. Review the original transaction.')
   if(Date.now()-Date.parse(created)>20*3600*1000)return stop('Check Stripe before retrying an expired request')
   const reserved=previous.filter(r=>!['failed','canceled'].includes(r.status||'')).reduce((s,r)=>s+r.amount,0)
   if(Math.max(reserved,charge.amount_refunded)+part.cents>intent.amount_received)return stop('Insufficient Stripe balance. Reconcile before retrying.')
   await reportStripeProgress(part.id,session.id,part.cents,'submitting')
   refund=await stripe.refunds.create({payment_intent:pid,amount:part.cents,metadata:{credit_part:part.id}},
     {idempotencyKey:'devkc-credit-'+part.id})
 }
 if(refund.amount!==part.cents||refund.currency!=='aud'||(part.stripe_reference && refund.id!==part.stripe_reference))return stop('Stripe reference mismatch')
 if(refund.amount===part.cents && refund.currency==='aud')await reportStripeProgress(part.id,session.id,part.cents,refund.status||'unknown',refund.id)
 if(refund.status!=='succeeded')return refund.status||'pending'
 await reconcileStripeRefund(stripe,refund.id)
 return 'confirmed'
}
