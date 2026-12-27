import {getAdminSupabase} from './adminAuth'
export const maintenanceFields = 'enabled,message,expected_at,revision'
export async function readShopMaintenance(){
  const {data,error}=await getAdminSupabase().from('shop_maintenance').select(maintenanceFields).eq('id',1).single()
  if(error || !data) throw createError({statusCode:503,statusMessage:'Maintenance settings unavailable'})
  return data
}
