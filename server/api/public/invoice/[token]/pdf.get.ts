import { invoiceDocument } from "~~/server/utils/onlineInvoice"
export default defineEventHandler(async event=>{
setHeader(event,"Cache-Control","private, no-store");setHeader(event,"X-Robots-Tag","noindex, nofollow");setHeader(event,"Referrer-Policy","no-referrer");
const token=String(getRouterParam(event,"token")||"");

const {pdf,filename}=await invoiceDocument(token)
setHeader(event,"Content-Type","application/pdf")
setHeader(event,"Content-Disposition",'attachment; filename="'+filename+'"')
return pdf
})