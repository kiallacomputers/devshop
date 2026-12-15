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
  if(!body||!['preview','send','terms'].includes(body.action))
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
  const [setting,defaults]=await Promise.all([
    db.from('kc_statement_terms').select('days').eq('account',id).maybeSingle(),
    db.from('accounting_payment_settings').select('terms_days').eq('id',1).single()
  ])
  if(setting.error||defaults.error)throw createError({statusCode:503,statusMessage:'Unable to load account terms.'})
  const saved=setting.data?.days??null
  const interval=[...(data||[])].reverse().map(i=>(Date.parse(i.due_date)-Date.parse(i.invoice_date))/86400000)
    .find(n=>[7,14,30].includes(n))
  const automatic=interval??Number(defaults.data.terms_days)
  const doc=statementData(data||[],today,openOnly,saved??automatic)
  if(!doc)throw createError({statusCode:409,statusMessage:'No matching invoices. Refresh the list.'})
  const delivery=process.env.DEVKC_INVOICE_GRAPH==='approved-only'
  const version=createHash('sha256').update(JSON.stringify({id,doc,delivery,saved})).digest('hex')
  if(body.action==='terms'){
    if(body.version!==version||![null,7,14,30].includes(body.days))
      throw createError({statusCode:409,statusMessage:'Refresh the statement and check the account terms.'})
    const {error:saveError}=await db.from('kc_statement_terms').upsert({
      account:id,days:body.days,updated_by:user.id||user.sub,updated_at:new Date().toISOString()
    },{onConflict:'account'})
    if(saveError)throw createError({statusCode:503,statusMessage:'Unable to save statement terms.'})
    return {ok:true}
  }
  if(body.action==='preview')return {...doc,saved,automatic,delivery,version,logo:COMPANY_LOGO_JPEG_BASE64,pdf:statementPdf(doc).toString('base64')}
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
