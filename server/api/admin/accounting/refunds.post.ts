import {getAdminSupabase,requireSuperAdmin} from "~~/server/utils/adminAuth"
import {checked,assertRefundSandbox,cardRefund} from "~~/server/utils/productCredit"

import {reportStripeProgress} from '~~/server/utils/stripeRefundAccounting'
export default defineEventHandler(async event=>{
 const user:any=await requireSuperAdmin(event)
 assertRefundSandbox()
 setHeader(event,'Cache-Control','no-store')
 const db=getAdminSupabase(), b=await readBody(event), actor=user.id||user.sub
 const bad=()=>createError({statusCode:400,statusMessage:'Invalid credit request'})
 if(!b||!/^[0-9a-f-]{36}$/i.test(b.id)||b.method||b.payment_method||b.destination)throw bad()
 if(b.action==='reserve'){
   if(![b.invoice,b.line,b.qty,b.cents].every(Number.isSafeInteger)||b.cents<=0||
      !['return','adjustment'].includes(b.kind)||typeof b.restock!=='boolean'||typeof b.reason!=='string'||!b.reason.trim())throw bad()
   checked(await db.rpc('reserve_product_credit',{p_id:b.id,p_invoice:b.invoice,p_line:b.line,p_kind:b.kind,
    p_qty:b.qty,p_cents:b.cents,p_reason:b.reason,p_restock:b.restock,p_actor:actor}))
 }else if(!['retry','confirm'].includes(b.action))throw bad()
 const credit=checked(await db.from('product_credits').select('*,product_credit_parts(*)').eq('id',b.id).single())
 if(credit.posted_at)return {status:'posted'}
 if(b.action==='confirm'){
   const part=credit.product_credit_parts.find((p:any)=>p.id===b.part)
   if(!part||part.method==='Stripe'||b.completed!==true||typeof b.reference!=='string'||!b.reference.trim()||
      credit.product_credit_parts.some((p:any)=>p.method==='Stripe'&&!p.confirmation))throw bad()
   const posted=checked(await db.rpc('confirm_product_credit',{p_part:part.id,p_reference:b.reference.trim(),
    p_actor:actor,p_session:null,p_cents:part.cents}))
   return {status:posted?'posted':'manual confirmation required'}
 }
 for(const part of credit.product_credit_parts){
   if(part.method!=='Stripe'||part.confirmation)continue
   const status=await cardRefund(part,credit.created_at).catch(async error=>{
     await reportStripeProgress(part.id,part.session_id,part.cents,'unknown')
     throw error
   })
   if(status!=='confirmed')return {status:'Stripe '+status+' — review before proceeding'}
 }
 return {status:credit.product_credit_parts.some((p:any)=>p.method!=='Stripe'&&!p.confirmation)?'manual confirmation required':'posted'}
})
