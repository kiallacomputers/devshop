import {getAdminSupabase} from '~~/server/utils/adminAuth'
export default defineEventHandler(async event=>{
 setHeader(event,'Cache-Control','no-store')
 const site=getHeader(event,'sec-fetch-site')
 if(site && site!=='same-origin')return sendNoContent(event)
 const body=await readBody(event)
 if(typeof body?.token==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.token)){
   await getAdminSupabase().rpc('record_invoice_visit',{link:body.token})
 }
 return sendNoContent(event)
})
