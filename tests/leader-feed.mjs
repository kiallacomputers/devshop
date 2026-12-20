import assert from 'node:assert/strict'
import {parseLeader,runLeader} from '../server/services/leader.mjs'
const header='Stock Code,Dealer Buy Price,Availability (Melbourne),Availability (Sydeny),Availability (Brisbane),Availability (Adelaide),Availability (Perth),Description'
const row='abc,"$1,234.50",1,2,3,4,5,"test, ""quoted""\r\nnext line"'
const csv='\uFEFF'+header+'\r\n'+row
assert.deepEqual(parseLeader(csv).ABC,{cost:1234.5,vic:1,nsw:2,qld:3,sa:4,wa:5})
for(const bad of [csv+'\n'+row, csv.slice(0,-1),csv.replace('1,2,3','1,2,-1'),csv.replace('1,234.50','0'),header,'<html>login','SKU,Status,Description,DBP (ex),RRP (inc)\na,,x,120,150']) assert.throws(()=>parseLeader(bad))
const link='https://partner.leadersystems.com.au/example?private=test'
let logged=0,calls=0
const db={rpc:async(name,args)=>{calls++;assert.equal(name,'leader_import');assert.equal(args.preview,true);return {data:{matched:1}}},from:()=>({insert:async()=>{logged++}})}
globalThis.fetch=async()=>new Response(csv)
assert.equal((await runLeader(db,link,'QA',true)).matched,1)
assert.match((await runLeader(db,'https://example.org','QA',true)).issue,/LEADER_FEED_URL/)
for(const status of [403,302,503]){
 globalThis.fetch=async()=>new Response('',{status})
 const out=await runLeader(db,link,'QA',false)
 assert.ok(out.issue && !out.issue.includes('private='))
}
assert.equal(calls,1)
assert.equal(logged,3)
console.log('Leader CSV, invalid pricing, stock, setup, authentication and failure checks passed')
