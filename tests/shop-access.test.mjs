import assert from 'node:assert/strict'
import {address,denial,callback} from '../shared/shopAccess.mjs'
import edge from '../netlify/edge-functions/shop-access.js'
const fixture={australia_only:true,blocked:['192.0.2.1'],trusted:['2001:db8::1']}
assert.equal(address('::ffff:192.0.2.1'),'192.0.2.1')
assert.equal(address('2001:0db8::1'),'2001:db8::1')
for(const input of ['192.0.2.300','127.1','::zzz','a','1.2.3.4,5.6.7.8']) assert.equal(address(input),'')
assert.equal(denial({...fixture,australia_only:false},'192.0.2.1','AU'),'blocked IP')
assert.equal(denial({...fixture,australia_only:false},'192.0.2.2','NZ'),'')
assert.equal(callback('GET','/api/stripe/webhook'),false)
const logs=[]
globalThis.Netlify={env:{get:()=> 'sb_secret_test'}}
globalThis.fetch=async(url,options)=>{
  if(options.body) logs.push(JSON.parse(options.body))
  return Response.json([fixture])
}
async function visit(path,country='US',ip='192.0.2.2',method='GET'){
  const req=new Request('https://example.org'+path,{method,headers:{'x-kc-edge-ip':'1.2.3.4','x-kc-edge-country':'AU'},body:method==='POST'?'original':undefined})
  return edge(req,{ip,geo:{country:{code:country}},waitUntil:()=>{},next:async r=>{
    assert.equal(r.headers.get('x-kc-edge-ip'),callback(method,path)?null:address(ip))
    if(method==='POST')assert.equal(await r.text(),'original')
    return new Response('ok')
  }})
}
for(const path of ['/','/admin','/api/auth/signin','/api/cart/track','/api/freight/quote','/api/stripe/create-checkout','/api/checkout/success','/api/stripe/webhook/extra']){
  assert.equal((await visit(path,'US',undefined,'POST')).status,403)
  assert.equal((await visit(path,'AU',undefined,'POST')).status,200)
}
assert.equal((await visit('/','AU','::ffff:192.0.2.1')).status,403)
assert.equal((await visit('/','NZ','2001:db8::1')).status,200)
assert.equal((await visit('/','')).status,403)
assert.equal(logs.length,10)
for(const path of ['/api/stripe/webhook','/api/order-transfer','/api/accounting-payto']){
  assert.equal((await visit(path,'US',undefined,'POST')).status,200)
  assert.equal((await visit(path)).status,403)
}
console.log('Shop network checks passed')
