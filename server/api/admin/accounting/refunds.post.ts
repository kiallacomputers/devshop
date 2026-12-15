import {deliverCredit} from '~~/server/utils/creditDelivery'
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
   const lines=b.items||[{line_id:b.line,kind:b.kind,qty:b.qty,cents:b.cents,restock:b.restock}]
   if(!Number.isSafeInteger(b.invoice)||!Array.isArray(lines)||!lines.length||lines.length>100||typeof b.reason!=='string'||!b.reason.trim()||
    lines.some((l:any)=>!l||![l.line_id,l.qty,l.cents].every(Number.isSafeInteger)||l.cents<=0||!['return','adjustment'].includes(l.kind)||typeof l.restock!=='boolean')||
    new Set(lines.map((l:any)=>l.line_id)).size!==lines.length)throw bad()
   checked(await db.rpc('reserve_credit_items',{p_id:b.id,p_invoice:b.invoice,p_items:lines,p_reason:b.reason,p_actor:actor}))
 }else if(!['retry','confirm','check','close','email'].includes(b.action))throw bad()
 const credit=checked(await db.from('product_credits').select('*,product_credit_parts(*)').eq('id',b.id).single())
 if(credit.closed_at)throw bad()
 if(credit.posted_at)return {status:'posted',email:await deliverCredit(b.id)}
 if(b.action==='email')throw bad()
 if(b.action==='close'){
   const cards=credit.product_credit_parts.filter((p:any)=>p.method==='Stripe')
   if(!cards.length)throw bad()
   for(const card of cards){
     if(card.confirmation || !['failed','canceled'].includes(card.stripe_state)||!card.stripe_reference)throw bad()
     const status=await cardRefund(card,credit.created_at,true)
     if(!['failed','canceled'].includes(status))throw bad()
   }
   checked(await db.rpc('close_failed_credit',{p_id:b.id,p_actor:actor}))
   return {status:'Failed request closed. Invoice balance released.'}
 }
 if(b.action==='confirm'){
   const part=credit.product_credit_parts.find((p:any)=>p.id===b.part)
   if(!part||['Stripe','Invoice balance'].includes(part.method)||b.completed!==true||typeof b.reference!=='string'||!b.reference.trim()||
      credit.product_credit_parts.some((p:any)=>p.method==='Stripe'&&!p.confirmation))throw bad()
   const posted=checked(await db.rpc('confirm_product_credit',{p_part:part.id,p_reference:b.reference.trim(),
    p_actor:actor,p_session:null,p_cents:part.cents}))
   return {status:posted?'posted':'manual confirmation required',email:posted?await deliverCredit(b.id):null}
 }
 for(const part of credit.product_credit_parts){
   if(part.method!=='Stripe'||part.confirmation)continue
   const status=await cardRefund(part,credit.created_at,b.action==='check').catch(async error=>{
     await reportStripeProgress(part.id,part.session_id,part.cents,'unknown')
     throw error
   })
   if(status!=='confirmed')return {status:'Stripe '+status+' — review before proceeding'}
 }
 return {status:credit.product_credit_parts.some((p:any)=>p.method!=='Stripe'&&!p.confirmation)?'manual confirmation required':'posted'}
})
