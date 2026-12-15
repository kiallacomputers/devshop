import { createHash } from 'node:crypto'
import { getAdminSupabase, requireSuperAdmin } from '~~/server/utils/adminAuth'
import { assertRefundSandbox } from '~~/server/utils/productCredit'
import { statementData,statementPdf,statementEmail } from '~~/server/utils/accountStatement'
import { COMPANY_LOGO_JPEG_BASE64 } from '~~/server/utils/invoicePdf'
import { sendDomainEmail } from '~~/server/utils/domainEmail'
import { sendApprovedInvoice } from '~~/server/utils/invoiceGraph'

export default defineEventHandler(async event=>{
  const user:any=await requireSuperAdmin(event)
  assertRefundSandbox()
  setHeader(event,'Cache-Control','private, no-store')
  const body=await readBody(event)
  if(!body||!['preview','send'].includes(body.action))
    throw createError({statusCode:400,statusMessage:'Invalid statement action.'})
  const db=getAdminSupabase()
  const openOnly=body.invoiceId!=null
  let id=body.account
  if(openOnly){
    if(!Number.isSafeInteger(body.invoiceId))throw createError({statusCode:400})
    const result=await db.from('kc_accounts').select('account').eq('id',body.invoiceId).single()
    id=result.data?.account
  }
  if(typeof id!=='string'||!id||id.length>1024)throw createError({statusCode:404,statusMessage:'Account unavailable.'})
  const {data,error}=await db.rpc('kc_activity',{b:{op:'statement',id},who:user.id||user.sub})
  if(error)throw createError({statusCode:503,statusMessage:'Unable to load account history.'})
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Sydney'}).format(new Date())
  const doc=statementData(data||[],today,openOnly)
  if(!doc)throw createError({statusCode:409,statusMessage:'No matching invoices. Refresh the list.'})
  const delivery=process.env.DEVKC_INVOICE_GRAPH==='approved-only'
  const version=createHash('sha256').update(JSON.stringify({id,doc,delivery})).digest('hex')
  if(body.action==='preview')return {...doc,delivery,version,logo:COMPANY_LOGO_JPEG_BASE64,pdf:statementPdf(doc).toString('base64')}
  if(!doc.email)throw createError({statusCode:422,statusMessage:'Check the email addresses on these invoices.'})
  if(version!==body.version)throw createError({statusCode:409,statusMessage:'Statement changed. Refresh and check the recipient and balance.'})
  const send=delivery?sendApprovedInvoice:sendDomainEmail
  try{
    await send({to:{address:doc.email},subject:'[DevKC test] Account statement - '+doc.date,
      html:statementEmail(doc),attachments:[{name:doc.filename,contentType:'application/pdf',content:statementPdf(doc)}]})
  }catch{
    throw createError({statusCode:502,statusMessage:delivery?'Check DevKC recipient approval and mail configuration.':'Unable to record the statement in the sandbox outbox.'})
  }
  return {delivery}
})
