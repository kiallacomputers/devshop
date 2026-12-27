import test from 'node:test'
import assert from 'node:assert/strict'
import {retired} from '../shared/storeBoundary.mjs'
test('Shop blocks old financial entry and product edit routes',()=>{
 for(const path of ['/admin/accounting','/admin/purchasing','/admin/freight','/admin/quotes','/admin/products/new','/api/admin/orders/1/refund','/api/public/invoice/old/checkout','/api/account/quotes/1/checkout','/api/admin/products/21','/api/admin/pricing-levels','/api/admin/categories','/api/admin/accounting/invoices'])assert.ok(retired(path,'POST'),path)
})
test('Read-only catalogue, cart, payment and handoff remain available',()=>{
 for(const path of ['/admin/products','/api/admin/products?view=list','/shoppingcart','/admin/orders','/account/orders/3','/admin/maintenance','/api/freight/pickup'])assert.equal(retired(path),false,path)
 for(const path of ['/api/stripe/create-checkout','/api/stripe/webhook','/api/freight/quote','/api/order-transfer','/api/accounting-payto'])assert.equal(retired(path,'POST'),false,path)
})