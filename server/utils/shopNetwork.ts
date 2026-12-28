import type {H3Event} from 'h3'
import {getAdminSupabase} from '~~/server/utils/adminAuth'
import {address} from '~~/shared/shopAccess.mjs'

export async function networkStep(event:H3Event,user_id:string,stage:string,order_id?:number) {
  try {
    const ip=address(getHeader(event,'x-kc-edge-ip'))
    const country=getHeader(event,'x-kc-edge-country') || 'ZZ'
    if(!ip || !user_id) return
    const {error}=await getAdminSupabase().from('shop_network_steps').insert({ip,country,user_id,stage,order_id})
    if(error) throw Error()
  } catch {
    console.error('Shop network step audit unavailable')
  }
}
