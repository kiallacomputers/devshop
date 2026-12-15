import {getAdminSupabase} from '~~/server/utils/adminAuth'
import {buildInvoicePdf} from '~~/server/utils/invoicePdf'
import {escapeHtml,sendDomainEmail} from '~~/server/utils/domainEmail'

export async function creditDocument(id:string){
 const {data,error}=await getAdminSupabase().from('product_credits')
  .select('number,posted_at,cents,gst,email_state,accounting_invoices(invoice_number,customer_name,customer_email),credit_items(qty,kind,cents,accounting_invoice_lines(description)),product_credit_parts(method,cents)')
  .eq('id',id).not('posted_at','is',null).single()
 const c:any=data
 if(error||!c||!c.credit_items.length)throw createError({statusCode:404,statusMessage:'Posted credit unavailable'})
 const invoice=c.accounting_invoices, number='CN-'+c.number, total=c.cents/100
 const details=c.product_credit_parts.map((p:any)=>p.method+': $'+(p.cents/100).toFixed(2))
 const pdf=buildInvoicePdf({id:number,creditFor:invoice.invoice_number,customer_name:invoice.customer_name,paid_at:c.posted_at,total,
  items:c.credit_items.map((item:any)=>({product_name:(item.kind==='return'?'Return: ':'Price adjustment: ')+item.accounting_invoice_lines.description,
    quantity:item.qty||1,price:item.cents/100/(item.qty||1),line_total:item.cents/100})),
  accounting:{number,due:'',subtotal:total-Number(c.gst),gst:Number(c.gst),paid:0,details,url:'DevKC sandbox copy'}})
 return {pdf,number,total,invoice,details,state:c.email_state}
}
export async function deliverCredit(id:string){
 const db=getAdminSupabase()
 try{
  const doc=await creditDocument(id)
  if(!doc.state || doc.state==='simulated')return doc.state
  const address=String(doc.invoice.customer_email||'').trim()
  if(!/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(address))throw Error('Missing invoice address')
  await sendDomainEmail({creditId:id,to:{address},subject:'Credit note '+doc.number+' for invoice '+doc.invoice.invoice_number,
   html:'<p>Hello '+escapeHtml(doc.invoice.customer_name||'there')+',</p><p>We have applied a credit of $'+doc.total.toFixed(2)+' to invoice '+escapeHtml(doc.invoice.invoice_number)+'. Your credit note is attached.</p><p>'+doc.details.map(escapeHtml).join('<br>')+'</p><p>Kialla Computers</p>',
   attachments:[{name:doc.number+'.pdf',contentType:'application/pdf',content:doc.pdf}]})
  const {error}=await db.from('product_credits').update({email_state:'simulated',email_at:new Date().toISOString()}).eq('id',id)
  if(error)throw error
  return 'simulated'
 }catch{
  await db.from('product_credits').update({email_state:'failed'}).eq('id',id).in('email_state',['queued','failed']).then(()=>{},()=>{})
  return 'failed'
 }
}
export async function deliverForPart(part:string){
 try{
  const {data}=await getAdminSupabase().from('product_credit_parts').select('credit_id').eq('id',part).single()
  if(data)await deliverCredit(data.credit_id)
 }catch{console.warn('Credit PDF remains queued')}
}
