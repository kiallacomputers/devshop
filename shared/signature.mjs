// Final AUD total including freight. In-store collection has no delivery.
export function requiresSignature(order) {
 return String(order?.shipping_service_code||'').toUpperCase()!=='STORE_PICKUP' &&
   Math.round(Number(order?.total)*100)>10000
}
export const localDelivery=order=>String(order?.shipping_service_code||'').toUpperCase().startsWith('LOCAL_')
export function signatureConfirmed(order,body) {
 return !requiresSignature(order) || (localDelivery(order) ? body?.signatureConfirmed===true : Boolean(order.tracking_number) &&
    body?.signatureTracking===order.tracking_number && body?.signatureConfirmed===true)
}
