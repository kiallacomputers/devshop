import {requireSuperAdmin} from "~~/server/utils/adminAuth"
import {ensureInvoiceLink,invoiceDocument} from "~~/server/utils/onlineInvoice"
import {sendDomainEmail,escapeHtml} from "~~/server/utils/domainEmail"
import {sendApprovedInvoice} from "~~/server/utils/invoiceGraph"

export default defineEventHandler(async event=>{
  await requireSuperAdmin(event)
  const {url,token}=await ensureInvoiceLink(Number(getRouterParam(event,"id")))
  const doc=await invoiceDocument(token)
  const address=String(doc.email||"").trim()
  if(!/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(address))
    throw createError({statusCode:422,statusMessage:"A valid invoice email is required."})
  const delivery=process.env.DEVKC_INVOICE_GRAPH==="approved-only"
  const send=delivery?sendApprovedInvoice:sendDomainEmail
  try {
    await send({
      to:{address},subject:"[DevKC test] Invoice "+doc.number,
      html:'<p>Sandbox invoice '+escapeHtml(doc.number)+'. Do not transfer money.</p><p><a href="'+url+'">View invoice and test payment options</a></p><p>This private link grants access to your invoice. Please do not forward it.</p>',
      attachments:[{name:doc.filename,contentType:"application/pdf",content:doc.pdf}]
    })
    return {url,delivery}
  }catch{
    throw createError({statusCode:502,statusMessage:"Email unavailable. Check sandbox recipient approval and mail configuration."})
  }
})