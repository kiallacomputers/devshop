import {getAdminSupabase,requireSuperAdmin} from "~~/server/utils/adminAuth"
import {checked,assertRefundSandbox} from "~~/server/utils/productCredit"
export default defineEventHandler(async event=>{
 await requireSuperAdmin(event)
 assertRefundSandbox()
 setHeader(event,'Cache-Control','private, no-store')
 const db=getAdminSupabase(), query=String(getQuery(event).sale||'').trim().toUpperCase().replace(/^#/,'')
 if(!/^(?:INV-KC-)?\d{1,12}$/.test(query))throw createError({statusCode:400,statusMessage:'Enter an order or invoice number'})
 const invoiceQuery=db.from('accounting_invoices').select('id,order_id,invoice_number,invoice_date,customer_name,status,total,paid_amount').in('status',['paid','issued'])
 const {data:i,error}=await (query.startsWith('INV-')?invoiceQuery.eq('invoice_number',query):invoiceQuery.eq('order_id',Number(query))).maybeSingle()
 if(error||!i) throw createError({statusCode:404,statusMessage:'Issued or paid invoice not found'})
 const [lines,sources,credits,legacy]=await Promise.all([
   db.from('product_credit_lines').select('*').eq('invoice_id',i.id).order('line_id'),
   db.from('product_credit_sources').select('*').eq('invoice_id',i.id).order('source'),
   db.from('product_credits').select('*,product_credit_parts(*),credit_items(*)').eq('invoice_id',i.id).is('closed_at',null).order('created_at',{ascending:false}),
   db.from('accounting_stripe_refunds').select('id,stripe_refund_id,amount,refund_date').eq('invoice_id',i.id)
 ]).then(rows=>rows.map(checked))
 sources.sort((a:any,b:any)=>Number(b.method==='Stripe')-Number(a.method==='Stripe'))
 const prior=legacy.filter((r:any)=>!credits.some((c:any)=>c.product_credit_parts.some((p:any)=>p.confirmation===r.stripe_refund_id)))
 const paid=Math.round(i.paid_amount*100)
 const blocked=prior.length?'Previous refunds have no recorded product allocation. Reconcile before issuing another credit.':
  sources.reduce((n:number,p:any)=>n+p.original_cents,0)!==paid?'Original payment records could not be verified.':''
 const due=Math.round(i.total*100)-paid
 if(due>0)sources.unshift({source:'balance',method:'Invoice balance',available:due,original_cents:due,original_ref:i.invoice_number})
 return {invoice:i,lines,sources,credits,legacy:prior,blocked}
})
