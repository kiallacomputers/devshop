import {getAdminSupabase,requireSuperAdmin} from '~~/server/utils/adminAuth'
export default defineEventHandler(async event=>{
 await requireSuperAdmin(event)
 setHeader(event,'Cache-Control','private, no-store')
 const query=getQuery(event)
 const ids=String(query.ids||'').split(',').map(Number)
 const detail=Number(query.detail)||null
 if(ids.length>200 || ids.some(id=>!Number.isSafeInteger(id)||id<=0) || (detail && !ids.includes(detail)))throw createError({statusCode:400})
 const {data,error}=await getAdminSupabase().rpc('invoice_activity_snapshot',{ids,detail})
 if(error)throw createError({statusCode:503,statusMessage:'Invoice activity unavailable'})
 if(detail){
   const {data:credits,error:progressError}=await getAdminSupabase().from('product_credits')
    .select('id,number,created_at,posted_at,product_credit_parts!inner(method,cents,confirmation,confirmed_at,stripe_state,stripe_reference,stripe_updated_at)')
    .eq('invoice_id',detail).is('closed_at',null).eq('product_credit_parts.method','Stripe').order('created_at',{ascending:false})
   if(!progressError)return {...data,stripeCredits:credits}
 }
 return data
})
