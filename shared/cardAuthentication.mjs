// Card is a separate opt-in test rail. Never allow a fallback to automatic capture.
export function cardOptions() {
  return {
    payment_method_types:['card'],
    payment_method_options:{card:{request_three_d_secure:'challenge'}},
    payment_intent_data:{capture_method:'manual',metadata:{kc_policy:'store_3ds_v1'}}
  }
}

// Called only after webhook signature, checkout, amount, user and item validation.
export async function captureAuthenticatedCard(stripe,id,cents) {
  const api=stripe.paymentIntents
  const pi=await api.retrieve(id,{expand:['latest_charge']})
  if(pi.id!==id || pi.livemode!==false || pi.amount!==cents || pi.currency!=='aud' ||
     pi.capture_method!=='manual' || pi.metadata?.kc_policy!=='store_3ds_v1')
    throw Error('Unexpected card intent')
  if(pi.status==='canceled') return false
  const charge=pi.latest_charge
  if(!charge || typeof charge==='string' || charge.payment_intent!==id ||
     charge.amount!==cents || charge.currency!=='aud' || charge.livemode!==false)
    throw Error('Unable to verify card authorisation')
  const details=charge.payment_method_details
  if(details?.type!=='card' || details.card?.three_d_secure?.result!=='authenticated'){
    if(pi.status==='requires_capture')
      await api.cancel(id,{}, {idempotencyKey:'kc-3ds-cancel-'+id})
    return false
  }
  if(charge.refunded || charge.amount_refunded!==0 || charge.disputed || charge.status!=='succeeded')
    return false
  if(pi.status==='succeeded')
    return charge.captured===true && charge.amount_captured===cents && pi.amount_received===cents
  if(pi.status!=='requires_capture'||pi.amount_capturable!==cents)
    throw Error('Card not ready to capture')
  const result=await api.capture(id,{amount_to_capture:cents},{idempotencyKey:'kc-3ds-capture-'+id})
  if(result.id!==id || result.status!=='succeeded' || result.amount_received!==cents ||
     result.currency!=='aud' || result.latest_charge!==charge.id)
    throw Error('Capture not confirmed')
  return true
}

export function sandboxCardAvailable(policy,config,env=process.env) {
  const key=String(env.STRIPE_SECRET_KEY||config.stripeSecretKey||'').trim()
  const webhook=String(env.STRIPE_WEBHOOK_SECRET||config.stripeWebhookSecret||'').trim()
  return policy?.card_enabled===true && /^(sk|rk)_test_\S+$/.test(key) && /^whsec_\S+$/.test(webhook)
}
