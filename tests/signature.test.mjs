import test from 'node:test'
import assert from 'node:assert/strict'
import {requiresSignature,signatureConfirmed} from '../shared/signature.mjs'
for(const method of ['Card','EFT','PayTo']){
 test(method+' delivery totals including freight',()=>{
  for(const shipping_service_code of ['LOCAL_FLAT_11','AUS_PARCEL_REGULAR','AUS_PARCEL_EXPRESS']){
   const o={method,shipping_service_code}
   assert.equal(requiresSignature({...o,total:'100.00'}),false)
   assert.equal(requiresSignature({...o,total:89.01+11}),true)
   assert.equal(requiresSignature({...o,total:99.99}),false)
  }
 })
}
test('pickup exempt',()=>assert.equal(requiresSignature({total:500,shipping_service_code:'STORE_PICKUP'}),false))
test('confirmation bound to saved tracking',()=>{
 const o={total:'100.01',tracking_number:'123'}
 const b={signatureConfirmed:true,signatureTracking:'123'}
 assert.equal(signatureConfirmed(o,b),true)
 assert.equal(signatureConfirmed(o,{}),false)
 assert.equal(signatureConfirmed({...o,tracking_number:'456'},b),false)
 assert.equal(signatureConfirmed({...o,tracking_number:null},b),false)
})
test('local delivery requires a signature plan without a tracking number',()=>{
 const o={total:112,shipping_service_code:'LOCAL_FLAT_11'}
 assert.equal(signatureConfirmed(o,{}),false)
 assert.equal(signatureConfirmed(o,{signatureConfirmed:true}),true)
})
