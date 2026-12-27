import {readShopMaintenance} from '~~/server/utils/shopMaintenance'
export default defineEventHandler(async event=>{
  setResponseHeader(event,'Cache-Control','no-store')
  return {enabled:(await readShopMaintenance()).enabled}
})
