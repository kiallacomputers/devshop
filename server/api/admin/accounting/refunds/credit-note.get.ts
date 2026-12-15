import { COMPANY_LOGO_JPEG_BASE64 } from "~~/server/utils/invoicePdf";
import {getAdminSupabase,requireSuperAdmin} from "~~/server/utils/adminAuth";
export default defineEventHandler(async event=>{
 await requireSuperAdmin(event);setHeader(event,"Cache-Control","no-store");
 const credit=getQuery(event).credit;
 if(credit){
   const {data:c,error}=await getAdminSupabase().from('product_credits')
    .select('number,kind,qty,cents,gst,email_state,credit_items(line_id,qty,kind,cents,restock,accounting_invoice_lines(description)),created_at,posted_at,restock,accounting_invoices(invoice_number,order_id,customer_name),accounting_invoice_lines(description),product_credit_parts(method,confirmation,cents,confirmed_at)')
    .eq('id',credit).not('posted_at','is',null).single()
   if(error||!c)throw createError({statusCode:404,statusMessage:'Posted credit not found'})
   const invoice:any=Array.isArray(c.accounting_invoices)?c.accounting_invoices[0]:c.accounting_invoices
   const line:any=Array.isArray(c.accounting_invoice_lines)?c.accounting_invoice_lines[0]:c.accounting_invoice_lines
   return {logo:"data:image/jpeg;base64,"+COMPANY_LOGO_JPEG_BASE64,number:'CN-'+c.number,invoice,created_at:c.created_at,posted_at:c.posted_at,
    description:(c.kind==='return'?'Return × '+c.qty:'Price adjustment')+' — '+line.description,
    items:c.credit_items,email:c.email_state,parts:c.product_credit_parts,restock:c.restock,
    refund:{amount:c.cents/100,gst_amount:c.gst,refund_date:c.posted_at,order_id:invoice.order_id}}
 }
 const id=Number(getQuery(event).id);
 if(!Number.isSafeInteger(id)||id<=0)throw createError({statusCode:400,statusMessage:"Invalid credit"});
 const db=getAdminSupabase();
 const {data:r,error}=await db.from("accounting_stripe_refunds").select("*").eq("id",id).single();
 if(error||!r)throw createError({statusCode:404,statusMessage:"Credit not found"});
 const {data:i,error:ie}=await db.from("accounting_invoices").select("invoice_number,invoice_date,customer_name").eq("id",r.invoice_id).single();
 if(ie||!i)throw createError({statusCode:503,statusMessage:"Original invoice unavailable"});
 return {logo:"data:image/jpeg;base64,"+COMPANY_LOGO_JPEG_BASE64,number:"CN-KC-"+String(r.id).padStart(6,"0"),refund:r,invoice:i};
});