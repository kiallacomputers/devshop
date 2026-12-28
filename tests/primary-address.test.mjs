import assert from 'node:assert/strict'
import {completeAddress,hasPrimary,needsAddressCheck} from '../shared/primaryAddress.mjs'
const valid={full_name:'Test Customer',address_line_1:'1 Example St',suburb:'Darwin',state:'NT',postcode:'0800',country:'AU',is_primary:true}
assert.equal(hasPrimary([]),false)
assert.equal(hasPrimary([{...valid,is_primary:false}]),false)
assert.equal(hasPrimary([valid]),true)
for (const key of ['full_name','address_line_1','suburb','state','postcode','country'])
  assert.equal(completeAddress({...valid,[key]:' '}),false)
for (const change of [{state:'NZ'},{country:'US'},{postcode:'800'},{postcode:'12345'}])
  assert.equal(hasPrimary([{...valid,...change}]),false)
for (const path of ['/','/account','/shoppingcart','/products/1']) assert.equal(needsAddressCheck(path),true)
for (const path of ['/admin','/admin/security','/auth/signin','/primary-address','/account/security','/checkout/success']) assert.equal(needsAddressCheck(path),false)
console.log('Primary address checks passed')
