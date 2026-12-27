export const validPayToAmount=cents=>Number.isSafeInteger(cents)&&cents>=50&&cents<=1000000
export function paymentState(type,status){
 if(type==='checkout.session.expired')return 'expired'
 if(type==='checkout.session.async_payment_failed')return 'failed'
 if(!['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(type))return null
 return status==='paid'?'paid':'pending'
}