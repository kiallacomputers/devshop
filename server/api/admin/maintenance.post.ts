import {requireSuperAdmin,getAdminSupabase} from '~~/server/utils/adminAuth'
import {maintenanceFields} from '~~/server/utils/shopMaintenance'
export default defineEventHandler(async event=>{
  const user=await requireSuperAdmin(event)
  if(getHeader(event,'x-shop-admin')!=='maintenance'||getHeader(event,'sec-fetch-site')==='cross-site') throw createError({statusCode:403})
  const b=await readBody(event)
  if(typeof b?.enabled!=='boolean'||typeof b.message!=='string'||!b.message.trim()||b.message.length>500||
    !Number.isSafeInteger(b.revision)||b.revision<1||
    (b.expected_at!==null && (typeof b.expected_at!=='string'||!Number.isFinite(Date.parse(b.expected_at))||
    new Date(b.expected_at).toISOString()!==b.expected_at||(b.enabled && Date.parse(b.expected_at)<=Date.now()))))
    throw createError({statusCode:400,statusMessage:'Check the message and expected reopening time'})
  const {data,error}=await getAdminSupabase().from('shop_maintenance').update({
    enabled:b.enabled,message:b.message.trim(),expected_at:b.enabled?b.expected_at:null,
    revision:b.revision+1,changed_by:user.id||user.sub,changed_at:new Date().toISOString()
  }).eq('id',1).eq('revision',b.revision).select(maintenanceFields).maybeSingle()
  if(error) throw createError({statusCode:503,statusMessage:'Could not save maintenance settings'})
  if(!data) throw createError({statusCode:409,statusMessage:'Settings changed. Reload before saving.'})
  return data
})
