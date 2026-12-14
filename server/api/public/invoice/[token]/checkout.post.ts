import Stripe from "stripe"
import {getAdminSupabase} from "~~/server/utils/adminAuth"

export default defineEventHandler(async event=>{
  setHeader(event,"Cache-Control","private, no-store")
  const token=getRouterParam(event,"token")||""
  if(!/^[a-f0-9-]{36}$/i.test(token)) throw createError({statusCode:404})
  const key=String(process.env.STRIPE_SECRET_KEY||useRuntimeConfig().stripeSecretKey||"").trim()
  if(!/^(sk|rk)_test_\S+$/.test(key)) throw createError({statusCode:503,statusMessage:"Test Checkout unavailable"})
  const db=getAdminSupabase()
  const stripe=new Stripe(key)
  const url="https://devkc.kiallacomputers.com.au/invoice/"+token
  for(let retry=0;retry<2;retry++){
    const {data:a,error}=await db.rpc("reserve_invoice_checkout",{p_token:token})
    if(error||!a) throw createError({statusCode:409,statusMessage:"Refresh the invoice to check payment availability."})
    const session=a.session_id ? await stripe.checkout.sessions.retrieve(a.session_id) :
      await stripe.checkout.sessions.create({
        mode:"payment",payment_method_types:["card"],expires_at:Number(a.expires),
        line_items:[{quantity:1,price_data:{currency:"aud",unit_amount:Number(a.cents),
          product_data:{name:"Kialla Computers – invoice payment #"+a.invoice_id}}}],
        metadata:{checkout_kind:"devkc_invoice",invoice_id:String(a.invoice_id),attempt_id:a.id},
        success_url:url+"?checkout=returned",cancel_url:url+"?checkout=cancelled"
      },{idempotencyKey:"devkc-invoice-"+a.id})
    if(session.livemode!==false||session.metadata?.attempt_id!==a.id) throw createError({statusCode:502})
    if(session.status==="expired"){
      await db.from("invoice_checkout_attempts").update({active:false}).eq("id",a.id).eq("session_id",session.id)
      continue
    }
    if(session.status!=="open"||!session.url) throw createError({statusCode:409,statusMessage:"Payment is processing. Refresh shortly."})
    if(!a.session_id){
      const saved=await db.from("invoice_checkout_attempts").update({session_id:session.id})
        .eq("id",a.id).eq("active",true).select("id").single()
      if(saved.error) throw createError({statusCode:503})
    }
    return {url:session.url}
  }
  throw createError({statusCode:503})
})
