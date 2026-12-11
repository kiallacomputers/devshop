import {getAdminSupabase,requireSuperAdmin} from "~~/server/utils/adminAuth";
export default defineEventHandler(async event=>{
 await requireSuperAdmin(event);setHeader(event,"Cache-Control","no-store");
 const id=Number(getQuery(event).id);
 if(!Number.isSafeInteger(id)||id<=0)throw createError({statusCode:400,statusMessage:"Invalid refund"});
 const db=getAdminSupabase();
 const {data:r,error}=await db.from("accounting_stripe_refunds").select("*").eq("id",id).single();
 if(error||!r)throw createError({statusCode:404,statusMessage:"Refund not found"});
 const {data:i,error:ie}=await db.from("accounting_invoices").select("invoice_number,customer_name").eq("id",r.invoice_id).single();
 if(ie||!i)throw createError({statusCode:503,statusMessage:"Invoice unavailable"});
 const money=new Intl.NumberFormat("en-AU",{style:"currency",currency:"AUD"}).format(Number(r.amount));
 return {subject:"[SANDBOX] Refund confirmation – "+i.invoice_number,body:"Hi "+(i.customer_name||"Customer")+",\n\nYour refund of "+money+" for invoice "+i.invoice_number+" has been processed through Stripe. Your bank may take several business days to display the funds.\n\nRefund reference: "+r.stripe_refund_id+"\n\nKind regards,\nKialla Computers\n\nSandbox preview only. No email has been sent."};
});