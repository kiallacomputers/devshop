import { renderInvoiceEmail } from "~~/server/utils/invoiceEmail"
import { COMPANY_LOGO_JPEG_BASE64 } from "~~/server/utils/invoicePdf"
import {getAdminSupabase,requireSuperAdmin} from "~~/server/utils/adminAuth"
import {ensureInvoiceLink,invoiceDocument} from "~~/server/utils/onlineInvoice"
import {sendDomainEmail} from "~~/server/utils/domainEmail"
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
      html:renderInvoiceEmail(doc,url),
      attachments:[
        {name:doc.filename,contentType:"application/pdf",content:doc.pdf},
        {name:"kialla.jpg",contentType:"image/jpeg",content:COMPANY_LOGO_JPEG_BASE64,contentId:"kc-logo"}
      ]
    })
    try{
      const {error}=await getAdminSupabase().from('invoice_activity').insert({invoice_id:Number(getRouterParam(event,'id')),kind:delivery?'sent':'simulation'})
      if(error)console.warn('Invoice activity unavailable')
    }catch{console.warn('Invoice activity unavailable')}
    return {url,delivery}
  }catch{
    throw createError({statusCode:502,statusMessage:"Email unavailable. Check sandbox recipient approval and mail configuration."})
  }
})