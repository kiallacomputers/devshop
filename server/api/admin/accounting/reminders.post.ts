import {getAdminSupabase,requireSuperAdmin} from '~~/server/utils/adminAuth'
import {assertRefundSandbox} from '~~/server/utils/productCredit'
export default defineEventHandler(async event=>{
 const user:any=await requireSuperAdmin(event)
 assertRefundSandbox()
 setHeader(event,'Cache-Control','private, no-store')
 const db=getAdminSupabase()
 const b=await readBody(event)
 if(!Number.isSafeInteger(b?.id)||!['preview','manual','pause','snooze','resume'].includes(b.action))
  throw createError({statusCode:400,statusMessage:'Invalid reminder request'})
 const {data,error}=await db.rpc('devkc_reminder',{p_id:b.id,p_action:b.action,p_actor:user.id||user.sub,
  p_due:b.due||null,p_balance:b.balance??null,p_recipient:b.recipient||null})
 if(error)throw createError({statusCode:409,statusMessage:'Reminder unavailable. Refresh before trying again.'})
 return data
})