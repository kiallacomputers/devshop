import assert from 'node:assert/strict'
import {cubicKg,cubicLabel} from '../app/cubicWeight.mjs'
const box = {length_cm:'37.8',width_cm:6.2,height_cm:4.4}
assert.equal(cubicLabel(cubicKg(box)), '0.258 kg')
assert.equal(cubicLabel(cubicKg({length_cm:75.6},box)), '0.516 kg')
assert.equal(cubicKg({weight_kg:1}), null)
assert.equal(cubicKg({...box,weight_kg:4}), cubicKg(box))
for (const height_cm of [0,-1,undefined,NaN,Infinity,'']) assert.equal(cubicKg({...box,height_cm}), null)
assert.equal(cubicLabel(null),'Dimensions missing')
assert.equal(cubicLabel(0.0001),'<0.001 kg')
