import { COMPANY_LOGO_JPEG_BASE64 } from "~~/server/utils/invoicePdf";
import {getAdminSupabase,requireSuperAdmin} from "~~/server/utils/adminAuth";
export default defineEventHandler(async event=>{
 await requireSuperAdmin(event);setHeader(event,"Cache-Control","no-store");
 const id=Number(getQuery(event).id);
 if(!Number.isSafeInteger(id)||id<=0)throw createError({statusCode:400,statusMessage:"Invalid credit"});
 const db=getAdminSupabase();
 const {data:r,error}=await db.from("accounting_stripe_refunds").select("*").eq("id",id).single();
 if(error||!r)throw createError({statusCode:404,statusMessage:"Credit not found"});
 const {data:i,error:ie}=await db.from("accounting_invoices").select("invoice_number,invoice_date,customer_name").eq("id",r.invoice_id).single();
 if(ie||!i)throw createError({statusCode:503,statusMessage:"Original invoice unavailable"});
 return {logo:"data:image/jpeg;base64,"+COMPANY_LOGO_JPEG_BASE64,number:"CN-KC-"+String(r.id).padStart(6,"0"),refund:r,invoice:i};
});