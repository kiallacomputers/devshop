import test from 'node:test'
import assert from 'node:assert/strict'
import {availability} from '../app/utils/availability.mjs'
const now=Date.parse('2026-12-27T03:00:00Z')
const at=hours=>new Date(now-hours*3600000).toISOString()
const item={stock:0,leader_stock_updated_at:at(1),leader_stock_vic:3}
const state=(changes={},v=null)=>availability({...item,...changes},v,now)
test('local stock takes priority',()=>assert.equal(state({stock:1}),'stock'))
test('all five warehouse regions qualify',()=>{
 for(const region of ['vic','nsw','qld','sa','wa'])assert.equal(state({leader_stock_vic:0,['leader_stock_'+region]:1}),'supplier')
})
test('stale, future and undated counts do not claim supplier stock',()=>{
 for(const stamp of [at(36),at(-1),null,'invalid','2026-10-10T10:08:41Z'])assert.equal(state({leader_stock_updated_at:stamp}),'order')
})
test('confirmed zero or no supplier feed remains backorder',()=>{
 assert.equal(state({leader_stock_vic:0}),'backorder')
 assert.equal(availability({stock:0}),'backorder')
})
test('variant availability does not borrow parent stock',()=>{
 const parent={has_variants:true,stock:6,product_variants:[{stock:4},{stock:0}]}
 assert.equal(state(parent),'stock')
 assert.equal(state(parent,{stock:0}),'backorder')
 assert.equal(state(parent,{stock:1}),'stock')
 assert.equal(state({...parent,product_variants:[{stock:4,active:false}]}),'backorder')
})
