import {getAdminSupabase, requireSuperAdmin} from '~~/server/utils/adminAuth'

export default defineEventHandler(async event => {
  await requireSuperAdmin(event)
  const term = String(getQuery(event).q || '').slice(0,80).replace(/[^\p{L}\p{N} -]/gu,' ').trim().replace(/\s+/g,'%')
  let query = getAdminSupabase().from('products')
    .select('id,name,product_code,price,stock')
    .eq('active',true)
  if (term) query = query.or(`name.ilike.%${term}%,product_code.ilike.%${term}%`)
  const {data,error} = await query.order('stock',{ascending:false,nullsFirst:false}).order('name').limit(30)
  if (error) throw createError({statusCode:503,statusMessage:'Catalogue unavailable'})
  return data || []
})
