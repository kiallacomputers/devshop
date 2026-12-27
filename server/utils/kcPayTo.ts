import {getAdminSupabase} from '~~/server/utils/adminAuth'
import {paymentState,validPayToAmount} from '~~/shared/payto.mjs'
export async function accountingCall(payload:Record<string,unknown>){
 const response=await fetch('https://kcaccountingdev.netlify.app/api/dev-payto',{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(12000)})
 if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))throw createError({statusCode:503,statusMessage:'Accounting DEV unavailable'})
 return response.json()
}
export async function relayPayTo(session:any,type:string,event:string,created:number){
 const state=paymentState(type,session.payment_status)
 if(!state)return {received:true,ignored:true}
 const id=session.metadata?.attempt_id
 const cents=session.amount_total
 if(!id||session.mode!=='payment'||session.currency!=='aud'||session.livemode!==false||session.payment_method_types?.join()!=='payto'||!validPayToAmount(cents)||String(cents)!==session.metadata.expected_amount_cents)throw createError({statusCode:400})
 const {data}=await getAdminSupabase().from('dev_payto_sessions').select('proof').eq('attempt',id).eq('session_id',session.id).single()
 if(!data?.proof)throw createError({statusCode:503})
 const intent=typeof session.payment_intent==='string'?session.payment_intent:session.payment_intent?.id
 const result=await accountingCall({op:'event',id,proof:data.proof,session:session.id,event,state,cents,intent,day:new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Sydney'}).format(new Date(created*1000))})
 if(result.state==='review')throw createError({statusCode:409,statusMessage:'Review changed invoice in KC Accounting'})
 return {received:true,state:result.state}
}