import {getAdminSupabase} from "~~/server/utils/adminAuth";
import {randomUUID} from "node:crypto";
import {buildInvoicePdf} from "~~/server/utils/invoicePdf";
export async function ensureInvoiceLink(id:number){
if(!Number.isSafeInteger(id)||id<=0)throw createError({statusCode:400,statusMessage:"Invalid invoice"});
const s=getAdminSupabase();
const {data,error}=await s.from("accounting_invoices").select("id,status,public_token").eq("id",id).single();
if(error||!data||!["issued","paid"].includes(data.status))throw createError({statusCode:404,statusMessage:"Issued invoice not found"});
let token=data.public_token;
if(!token){const result=await s.from("accounting_invoices").update({public_token:randomUUID()}).eq("id",id).is("public_token",null).select("public_token").maybeSingle();
if(result.error)throw createError({statusCode:500,statusMessage:"Unable to create invoice link"});
token=result.data?.public_token;
if(!token){const retry=await s.from("accounting_invoices").select("public_token").eq("id",id).single();
token=retry.data?.public_token;
}}if(!token)throw createError({statusCode:500,statusMessage:"Unable to create invoice link"});

return {token,url:"https://devkc.kiallacomputers.com.au/invoice/"+token}
}

export async function invoiceDocument(token:string){
if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token))throw createError({statusCode:404,statusMessage:"Invoice not found"});

const s=getAdminSupabase();

const {data:i,error}=await s.from("accounting_invoices").select("invoice_number,customer_email,customer_name,invoice_date,due_date,status,subtotal,gst_amount,total,paid_amount,accounting_invoice_lines(description,quantity,unit_price,line_total)").eq("public_token",token).in("status",["issued","paid"]).maybeSingle();

if(error||!i)throw createError({statusCode:404,statusMessage:"Invoice not found"});

const {data:p,error:pe}=await s.from("accounting_payment_settings").select("stripe_enabled,eft_enabled,bank_name,account_name,bsb,account_number").eq("id",1).single();

if(pe||!p)throw createError({statusCode:503,statusMessage:"Payment settings unavailable"});

const details=["SANDBOX - TEST INVOICE. Do not transfer money."];

if(i.status==="issued"&&Number(i.total)>Number(i.paid_amount)&&p.eft_enabled)details.push("EFT: "+p.bank_name,"Account: "+p.account_name,"BSB: "+p.bsb+"  Account number: "+p.account_number,"Reference: "+i.invoice_number);

const pdf=buildInvoicePdf({id:i.invoice_number,customer_name:i.customer_name,paid_at:i.invoice_date,total:Number(i.total),items:i.accounting_invoice_lines.map(l=>({product_name:l.description,quantity:Number(l.quantity),price:Number(l.unit_price),line_total:Number(l.line_total)})),accounting:{number:i.invoice_number,due:i.due_date||"Not specified",subtotal:Number(i.subtotal),gst:Number(i.gst_amount),paid:Number(i.paid_amount),details,url:"https://devkc.kiallacomputers.com.au/invoice/"+token}});


return {pdf,customer:i.customer_name,issued:i.invoice_date,due:i.due_date,
  total:Number(i.total),paid:Number(i.paid_amount),gst:Number(i.gst_amount),
  settled:i.status==="paid",stripe:!!p.stripe_enabled,number:i.invoice_number,email:i.customer_email,filename:String(i.invoice_number).replace(/[^a-zA-Z0-9_-]/g,"_")+".pdf"}
}