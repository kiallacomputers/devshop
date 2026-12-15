import {getAdminSupabase,requireSuperAdmin} from '~~/server/utils/adminAuth'
import {assertRefundSandbox} from '~~/server/utils/productCredit'
export default defineEventHandler(async event=>{
 const user:any=await requireSuperAdmin(event)
 assertRefundSandbox()
 setHeader(event,'Cache-Control','private, no-store')
 const db=getAdminSupabase()
 const rows:any[]=[]
 for(let start=0;;start+=200){
  const {data,error}=await db.from('invoice_followup_queue').select('*').order('due_date',{nullsFirst:false}).order('id').range(start,start+199)
  if(error)throw createError({statusCode:503,statusMessage:'Unable to load outstanding invoices'})
  rows.push(...data)
  if(data.length<200)break
 }
 const {data,error}=await db.from('invoice_reminders').select('id,reminder_day,automatic,balance,accounting_invoices(invoice_number)').order('id',{ascending:false}).limit(25)
 if(error)throw createError({statusCode:503,statusMessage:'Unable to load reminder history'})
 return {rows,history:data}
})