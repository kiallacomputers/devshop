import {address as parseClientIp} from './shopAccess.mjs'

// A checkout session or EFT order already exists. Never turn audit failures into a retry.
export async function recordCheckoutNetwork(db,session_ref,readHeader) {
  try {
    const ip=parseClientIp(readHeader('x-kc-edge-ip'))
    const country=readHeader('x-kc-edge-country') || 'ZZ'
    if(!ip) throw Error()
    const {error}=await db.from('shop_checkout_ips').insert({session_ref,ip,country})
    if(error && error.code!=='23505') throw Error()
  } catch {
    console.error('Shop checkout network audit failed')
  }
}
