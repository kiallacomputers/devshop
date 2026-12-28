import {getAdminSupabase,requireSuperAdmin} from '~~/server/utils/adminAuth'
import {address,denial} from '~~/shared/shopAccess.mjs'

function parse(value:unknown) {
  if (typeof value !== 'string' || value.length > 10000) throw createError({statusCode:400})
  const ips = [...new Set(value.split(/[\s,]+/).filter(Boolean).map(address))]
  if (ips.includes('') || ips.length > 200)
    throw createError({statusCode:400,statusMessage:'Enter up to 200 individual IPv4 or IPv6 addresses per list.'})
  return ips
}

export default defineEventHandler(async event => {
  setHeader(event,'Cache-Control','private, no-store')
  await requireSuperAdmin(event)
  const db=getAdminSupabase()
  const ip=address(getHeader(event,'x-kc-edge-ip'))
  const country=getHeader(event,'x-kc-edge-country') || 'ZZ'
  if (event.method === 'PUT') {
    const body=await readBody(event)
    if(typeof body?.australia_only !== 'boolean' || !Number.isInteger(body.version))
      throw createError({statusCode:400})
    const rules={australia_only:body.australia_only,blocked:parse(body.blocked),trusted:parse(body.trusted)}
    if(rules.blocked.some(x=>rules.trusted.includes(x)))
      throw createError({statusCode:400,statusMessage:'An IP cannot be both trusted and blocked.'})
    if(denial(rules,ip,country))
      throw createError({statusCode:400,statusMessage:'This would lock you out. Check your current IP and country.'})
    const {data,error}=await db.from('shop_access_rules').update({...rules,version:body.version+1})
      .eq('id',1).eq('version',body.version).select('version').maybeSingle()
    if(error) throw createError({statusCode:503})
    if(!data) throw createError({statusCode:409,statusMessage:'Settings changed. Reload before saving.'})
    return data
  }
  if(event.method!=='GET') throw createError({statusCode:405})
  const [rules,blocked,orders]=await Promise.all([
    db.from('shop_access_rules').select('*').eq('id',1).single(),
    db.from('shop_access_denials').select('created_at,ip,country,reason').order('created_at',{ascending:false}).limit(100),
    db.from('shop_order_network').select('*').order('created_at',{ascending:false}).limit(100)
  ])
  if(rules.error || blocked.error || orders.error) throw createError({statusCode:503})
  return {ip,country,rules:rules.data,blocked:blocked.data,orders:orders.data}
})
