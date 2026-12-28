import test from 'node:test'
import assert from 'node:assert/strict'
import {recordCheckoutNetwork} from '../shared/checkoutNetwork.mjs'
for(const ref of ['cs_test_example','eft:KC-ABCDEF123456']){
 test('record edge IP after '+ref,async()=>{
  const writes=[]
  const db={from:table=>({insert:async row=>{writes.push({table,row});return {error:null}}})}
  await recordCheckoutNetwork(db,ref,key=>({'x-kc-edge-ip':'192.0.2.1','x-kc-edge-country':'AU'})[key])
  assert.deepEqual(writes,[{table:'shop_checkout_ips',row:{session_ref:ref,ip:'192.0.2.1',country:'AU'}}])
 })
}
test('a failed audit cannot prevent returning a checkout session',async()=>{
 const db={from:()=>({insert:async()=>{throw Error('unavailable')}})}
 for(const read of [()=>'',()=>{throw Error('no header')},()=> '192.0.2.2']){
   await assert.doesNotReject(recordCheckoutNetwork(db,'cs_test_example',read))
 }
})
