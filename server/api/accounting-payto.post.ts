import {getAdminSupabase} from '~~/server/utils/adminAuth'
import {enforceRateLimit} from '~~/server/utils/rateLimit'
import {accountingCall,relayPayTo} from '~~/server/utils/kcPayTo'
import {validPayToAmount} from '~~/shared/payto.mjs'
export default defineEventHandler(async event=>{
 setHeader(event,'Cache-Control','private, no-store')
 await enforceRateLimit(event,{bucket:'kc-payto',max:40,windowSeconds:60})
 const {id,proof}=await readBody(event)||{}
 if(![id,proof].every(v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v)))throw createError({statusCode:403})
 const key=String(process.env.STRIPE_SECRET_KEY||useRuntimeConfig().stripeSecretKey||'').trim()
 if(!/^(sk|rk)_test_\S+$/.test(key))throw createError({statusCode:503})
 const db=getAdminSupabase()
 const {data:settings}=await db.from('accounting_payment_settings').select('payto_enabled').eq('id',1).single()
 if(!settings?.payto_enabled)throw createError({statusCode:403})
 const {ref,cents,expires}=await accountingCall({op:'lookup',id,proof})
 if(!validPayToAmount(cents)||!/^INV-\d+$/.test(ref))throw createError({statusCode:409})
 const {default:Stripe}=await import('stripe')
 const stripe=new Stripe(key)
 const {data:saved,error}=await db.from('dev_payto_sessions').select('session_id').eq('attempt',id).maybeSingle()
 if(error)throw createError({statusCode:503})
 const back='https://devkc.kiallacomputers.com.au/payto-return'
 const session=saved?await stripe.checkout.sessions.retrieve(saved.session_id):
  await stripe.checkout.sessions.create({
   mode:'payment',payment_method_types:['payto'],expires_at:Number(expires),
   line_items:[{quantity:1,price_data:{currency:'aud',unit_amount:cents,product_data:{name:'KC Accounting DEV · '+ref}}}],
   metadata:{checkout_kind:'kc_dev_payto',attempt_id:id,expected_amount_cents:String(cents)},
   success_url:back,cancel_url:back+'?cancelled=1'
  },{idempotencyKey:'kc-dev-payto-'+id})
 if(session.livemode!==false||session.metadata?.attempt_id!==id||session.amount_total!==cents||session.currency!=='aud'||session.payment_method_types.join()!=='payto')throw createError({statusCode:409})
 if(!saved){
  const {error}=await db.from('dev_payto_sessions').upsert({session_id:session.id,attempt:id,proof},{onConflict:'session_id',ignoreDuplicates:true})
  if(error)throw createError({statusCode:503})
 }
 if(session.status==='open'&&session.url)return {url:session.url}
 if(session.status==='expired')return relayPayTo(session,'checkout.session.expired','evt_expired'+id.replaceAll('-',''),Math.floor(Date.now()/1000))
 return {state:'pending'}
})