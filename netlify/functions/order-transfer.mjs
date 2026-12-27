export const config={schedule:'*/2 * * * *'}
export default async function transfer(){
 const key=(process.env.SUPABASE_SECRET_KEY||process.env.NUXT_SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY)?.trim()
 if(!key)throw Error('DEV shop service configuration missing')
 const base='https://jwnpjwgjmufxipttjqdp.supabase.co/rest/v1/'
 const headers={apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key}),'Content-Type':'application/json'}
 async function shop(path,body){
  const response=await fetch(base+path,{headers,method:body?'POST':'GET',redirect:'error',body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(7000)})
  if(!response.ok)throw Error('DEV transfer database '+response.status)
  return body?null:response.json()
 }
 const rows=await shop('dev_order_transfer?finished=eq.false&select=ticket,order_id&order=checked_at.asc.nullsfirst,order_id.asc&limit=20')
 for(let i=0;i<rows.length;i+=5)await Promise.all(rows.slice(i,i+5).map(async ({ticket,order_id})=>{
  try{
   const r=await fetch('https://kcaccountingdev.netlify.app/api/shop-order',{method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',body:JSON.stringify({ticket}),signal:AbortSignal.timeout(12000)})
   if(!r.ok)throw Error()
   const result=await r.json()
   if(result.accepted!==true)throw Error()
   await shop('rpc/dev_transfer_done',{p_ticket:ticket,p_paid:result.paid===true})
  }catch{
   console.warn('Order transfer deferred',order_id)
   await fetch(base+'dev_order_transfer?order_id=eq.'+order_id,{method:'PATCH',headers,redirect:'error',body:JSON.stringify({checked_at:new Date().toISOString()})})
  }
 }))
}