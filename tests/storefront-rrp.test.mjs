import test from 'node:test'
import assert from 'node:assert/strict'
import {samePrice,showStorefrontGst,showStorefrontRrp} from '../app/utils/storefrontPricing.ts'
test('RRP display enabled and GST display disabled',()=>{assert.equal(showStorefrontRrp,true);assert.equal(showStorefrontGst,false)})
test('same prices compare at cents without treating missing or zero RRP as a match',()=>{assert.equal(samePrice('109.00',109),true);assert.equal(samePrice(109,108.99),false);assert.equal(samePrice(null,0),false);assert.equal(samePrice(undefined,109),false)})
