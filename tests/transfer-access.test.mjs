import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const source=readFileSync(new URL('../server/middleware/storefront-access.ts',import.meta.url),'utf8')
const allow=new Function(source.slice(source.indexOf('const publicPages'),source.indexOf('export default'))+';return {publicPages,publicPosts}')
test('DEV handoff reaches proof checks without customer session',()=>{
 const {publicPages,publicPosts}=allow()
 for(const path of ['/api/order-transfer','/api/accounting-payto']){
  assert.ok(publicPosts.has(path))
  assert.ok(!publicPages.has(path))
 }
 assert.ok(!publicPosts.has('/api/stripe/create-checkout'))
 assert.ok(publicPages.has('/payto-return'))
})
