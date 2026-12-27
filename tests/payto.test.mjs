import test from 'node:test'
import assert from 'node:assert/strict'
import {paymentState,validPayToAmount} from '../shared/payto.mjs'
import {readFileSync} from 'node:fs'
test('PayTo limits in AUD cents',()=>{
 for(const n of [50,1000000])assert.ok(validPayToAmount(n))
 for(const n of [0,49,1000001,90.2,'100',null])assert.ok(!validPayToAmount(n))
})
test('delayed confirmation, failure and expiration',()=>{
 assert.equal(paymentState('checkout.session.completed','unpaid'),'pending')
 assert.equal(paymentState('checkout.session.completed','paid'),'paid')
 assert.equal(paymentState('checkout.session.async_payment_succeeded','paid'),'paid')
 assert.equal(paymentState('checkout.session.async_payment_failed','unpaid'),'failed')
 assert.equal(paymentState('checkout.session.expired','unpaid'),'expired')
 assert.equal(paymentState('checkout.session.created','paid'),null)
})
test('Shop checkout carries selected method and no card or invoice creation',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
 assert.match(read('app/pages/shoppingcart.vue'),/create-checkout[^]{1,110}method:method.value/)
 for(const p of ['stripe/create-checkout','accounting-payto','account/quotes/[quoteId]/checkout'])assert.match(read('server/api/'+p+'.post.ts'),/payment_method_types:\[['"]payto['"]\]/)
 assert.doesNotMatch(read('server/api/stripe/webhook.post.ts'),/postPaidOrderToAccounting/)
 assert.doesNotMatch(read('server/utils/orderEmail.ts'),/buildInvoicePdf|invoiceFor/)
})