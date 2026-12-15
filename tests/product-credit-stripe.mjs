import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const code=p=>stripTypeScriptTypes(readFileSync(p,'utf8').replace(/^import .*$/gm,'').replaceAll('export async','async').replaceAll('export function','function').replace('export default','const handler=').replace('const {default:Stripe}=await import(\'stripe\')','const Stripe=mockStripe'))
const fn=new Function('mockStripe','getAdminSupabase','requireSuperAdmin','process',`
 const deliverForPart=async part=>{if(part!=='part1')throw Error('Incorrect credit email')}
 const createError=e=>new Error(e.statusMessage),defineEventHandler=f=>f,readBody=e=>e,setHeader=()=>{}
 ${code('server/utils/stripeRefundAccounting.ts')}
 ${code('server/utils/productCredit.ts')}
 ${code('server/api/admin/accounting/refunds.post.ts')}
 return {cardRefund,handler}
`)
const session={id:'cs_test_123',payment_intent:'pi_test',payment_status:'paid',currency:'aud',amount_total:500,livemode:false}
const part={id:'part1',session_id:session.id,source:'receipt-1',original_ref:'pi_test',original_cents:500,cents:100}
let refunds=[],calls=0,confirmed=0
const stripe={checkout:{sessions:{retrieve:async()=>session,list:async()=>({data:[session]})}},
 paymentIntents:{retrieve:async()=>({status:'succeeded',currency:'aud',amount_received:500,livemode:false,latest_charge:{paid:true,captured:true,livemode:false,amount_refunded:0}})},
 refunds:{list:()=>({autoPagingToArray:async()=>refunds}),retrieve:async()=>refunds[0],create:async(b,k)=>{
 assert.equal(b.payment_intent,'pi_test');assert.equal(b.amount,100);assert.equal(k.idempotencyKey,'devkc-credit-part1')
 calls++;const r={...b,status:'succeeded',currency:'aud',id:'re_123'};refunds.push(r);return r}}}
let admin=false
const states=[]
const from=name=>({update:values=>{
 assert.equal(name,'product_credit_parts')
 states.push(values.stripe_state)
 return {eq(){return this},is(){return this},or(){return this}}
}})
const {cardRefund,handler}=fn(function(){return stripe},()=>({from,rpc:async(name,b)=>{assert.equal(name,'confirm_product_credit');assert.equal(b.p_session,session.id);confirmed++;return {data:true}}}),async()=>{if(!admin)throw Error('denied');return {id:'user'}},{env:{SUPABASE_URL:'https://jwnpjwgjmufxipttjqdp.supabase.co',STRIPE_SECRET_KEY:'sk_test_mock'}})
await assert.rejects(handler({}),/denied/);admin=true
await assert.rejects(handler({id:'a'.repeat(36),method:'Cash',action:'reserve'}),/Invalid/)
const now=new Date().toISOString()
await assert.rejects(cardRefund(part,now,true),/No matching/)
assert.equal(calls,0)
await assert.rejects(cardRefund({...part,original_ref:'pi_different'},now),/mismatch/)
await assert.rejects(cardRefund({...part,session_id:'cs_live_123'},now),/Test payment/)
await cardRefund(part,now);await cardRefund(part,now);assert.equal(calls,1);assert.equal(confirmed,2)
assert.deepEqual(states,['submitting','succeeded','succeeded'])
for(const status of ['pending','requires_action','canceled']){
 refunds[0].status=status
 assert.equal(await cardRefund(part,now),status)
 assert.equal(states.at(-1),status)
}
refunds[0].status='failed';assert.equal(await cardRefund(part,now),'failed');assert.equal(confirmed,2)
assert.equal(states.at(-1),'failed');assert.equal(calls,1)
console.log('Refund source, access, retry and failure checks passed')
