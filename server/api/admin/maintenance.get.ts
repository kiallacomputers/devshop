import {requireSuperAdmin} from '~~/server/utils/adminAuth'
import {readShopMaintenance} from '~~/server/utils/shopMaintenance'
export default defineEventHandler(async event=>{
  setResponseHeader(event,'Cache-Control','private, no-store')
  await requireSuperAdmin(event)
  return readShopMaintenance()
})
