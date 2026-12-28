import test from 'node:test'
import assert from 'node:assert/strict'
import {cardOptions,captureAuthenticatedCard,sandboxCardAvailable} from '../shared/cardAuthentication.mjs'
function fixture(result='authenticated') {
 const charge={id:'ch_test',payment_intent:'pi_test',livemode:false,status:'succeeded',amount:10001,
  currency:'aud',amount_refunded:0,disputed:false,refunded:false,captured:false,
  payment_method_details:{type:'card',card:{three_d_secure:{result}}}}
 const pi={id:'pi_test',currency:'aud',amount:10001,amount_capturable:10001,latest_charge:charge,
  status:'requires_capture',livemode:false,capture_method:'manual',metadata:{kc_policy:'store_3ds_v1'}}
 const actions=[]
 const stripe={paymentIntents:{
  retrieve:async()=>pi,
  cancel:async()=>{actions.push('cancel');pi.status='canceled'},
  capture:async(id,params,opts)=>{
   assert.equal(opts.idempotencyKey,'kc-3ds-capture-pi_test')
   assert.equal(params.amount_to_capture,10001)
   actions.push('capture');pi.status='succeeded';pi.amount_received=10001
   charge.captured=true;charge.amount_captured=10001
   return {...pi,latest_charge:charge.id}
  }
 }}
 return {actions,pi,charge,stripe,run:()=>captureAuthenticatedCard(stripe,'pi_test',10001)}
}
test('checkout requests 3DS with manual capture',()=>{
 const o=cardOptions()
 assert.equal(o.payment_method_options.card.request_three_d_secure,'challenge')
 assert.equal(o.payment_intent_data.capture_method,'manual')
})
test('authenticated card captured once on duplicate webhook',async()=>{
 const f=fixture()
 assert.equal(await f.run(),true)
 assert.equal(await f.run(),true)
 assert.deepEqual(f.actions,['capture'])
})
for(const result of ['attempt_acknowledged','failed','not_supported','processing_error','exempted',null]){
 test('cancel uncaptured authorisation for '+result,async()=>{
  const f=fixture(result)
  if(!result)delete f.charge.payment_method_details.card.three_d_secure
  assert.equal(await f.run(),false)
  assert.equal(await f.run(),false)
  assert.deepEqual(f.actions,['cancel'])
 })
}
test('reject mismatched amount, currency, environment and payment mode',async()=>{
 for(const patch of [{amount:10000},{currency:'usd'},{livemode:true},{capture_method:'automatic'},{metadata:{}},{latest_charge:null}]){
  const f=fixture()
  Object.assign(f.pi,patch)
  await assert.rejects(f.run)
  assert.deepEqual(f.actions,[])
 }
})
test('reject refunds, disputes and short capture',async()=>{
 for(const patch of [{amount_refunded:1},{disputed:true},{status:'failed'}]){
  const f=fixture()
  Object.assign(f.charge,patch)
  assert.equal(await f.run(),false)
  assert.deepEqual(f.actions,[])
 }
 const f=fixture()
 f.stripe.paymentIntents.capture=async()=>({id:'pi_test',status:'succeeded',currency:'aud',latest_charge:'ch_test',amount_received:1})
 await assert.rejects(f.run)
})

test('Accounting controls cards only with sandbox credentials and a webhook',()=>{
 const yes={card_enabled:true},env={STRIPE_SECRET_KEY:'sk_test_example',STRIPE_WEBHOOK_SECRET:'whsec_example'}
 assert.equal(sandboxCardAvailable(yes,{},env),true)
 for(const card_enabled of [false,null,undefined,'true',1])
   assert.equal(sandboxCardAvailable({card_enabled},{},{...env,DEV_SHOP_CARD_3DS:'true'}),false)
 for(const STRIPE_SECRET_KEY of ['','sk_live_example','rk_live_example'])
   assert.equal(sandboxCardAvailable(yes,{},{...env,STRIPE_SECRET_KEY}),false)
 assert.equal(sandboxCardAvailable(yes,{},{...env,STRIPE_WEBHOOK_SECRET:''}),false)
 assert.equal(sandboxCardAvailable(yes,{stripeSecretKey:'rk_test_example',stripeWebhookSecret:'whsec_example'},{}),true)
})
