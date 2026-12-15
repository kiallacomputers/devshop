import {requireSuperAdmin} from '~~/server/utils/adminAuth'
import {creditDocument} from '~~/server/utils/creditDelivery'
import {assertRefundSandbox} from '~~/server/utils/productCredit'
export default defineEventHandler(async event=>{
 await requireSuperAdmin(event)
 assertRefundSandbox()
 const doc=await creditDocument(String(getQuery(event).credit||''))
 setHeader(event,'Cache-Control','private, no-store')
 setHeader(event,'Content-Type','application/pdf')
 setHeader(event,'Content-Disposition','attachment; filename="'+doc.number+'.pdf"')
 return doc.pdf
})