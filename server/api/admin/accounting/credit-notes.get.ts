import {getAdminSupabase,requireSuperAdmin} from "~~/server/utils/adminAuth"
import {checked,assertRefundSandbox} from "~~/server/utils/productCredit"
export default defineEventHandler(async event=>{
 await requireSuperAdmin(event)
 assertRefundSandbox()
 setHeader(event,'Cache-Control','private, no-store')
 const db=getAdminSupabase(), id=Number(getQuery(event).invoice)
 const join='accounting_invoices(invoice_number,customer_name)'
 let current=db.from('product_credits').select('id,number,created_at,posted_at,kind,cents,product_credit_parts(confirmation),'+join)
 let old=db.from('accounting_stripe_refunds').select('id,amount,refund_date,stripe_refund_id,'+join)
 if(id){current=current.eq('invoice_id',id);old=old.eq('invoice_id',id)}
 const credits=checked(await current),legacy=checked(await old)
 const matched=new Set(credits.flatMap((c:any)=>c.product_credit_parts.map((p:any)=>p.confirmation)))
 return [...credits.map((c:any)=>({...c.accounting_invoices,number:'CN-'+c.number,date:c.created_at,posted:!!c.posted_at,
   kind:c.kind==='return'?'Product return':'Price adjustment',amount:c.cents/100,
   url:c.posted_at?'/admin/accounting/credit-note?credit='+c.id:'/admin/accounting/refunds?invoice='+c.accounting_invoices.invoice_number})),
 ...legacy.filter((r:any)=>!matched.has(r.stripe_refund_id)).map((r:any)=>({...r.accounting_invoices,number:'Previous #'+r.id,date:r.refund_date,posted:true,kind:'Stripe refund',amount:r.amount,url:'/admin/accounting/credit-note?id='+r.id}))]
 .sort((a,b)=>b.date.localeCompare(a.date))
})