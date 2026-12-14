// Run from the repository root with Node 24+. No network or real credentials.
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
const token=randomUUID(), noop=()=>{}, identity=x=>x
const invoice={id:1,public_token:token,status:'issued',total:10,paid_amount:2.5,invoice_number:'QA',invoice_date:'2026-12-14',customer_email:'qa@example.invalid',accounting_invoice_lines:[{description:'Test',quantity:1,unit_price:10,line_total:10}]}
const env={STRIPE_SECRET_KEY:'sk_test_mock',STRIPE_WEBHOOK_SECRET:'mock',MICROSOFT_CLIENT_ID:'mock',MICROSOFT_CLIENT_SECRET:'mock',MICROSOFT_TENANT_ID:'mock',MICROSOFT_SENDER_EMAIL:invoice.customer_email}
let mail,summary,request,event,posts=0,signature='mock',enabled=true
const db={
 from(table){
  const row={data:table==='accounting_payment_settings'?{stripe_enabled:enabled}:invoice}
  return {select(){return this},eq(){return this},in(){return this},update(){return this},
   insert(data){summary=data;return {}},single:()=>row,maybeSingle:()=>row}
 },
 rpc(name,args){
  if(name==='reserve_invoice_checkout')return enabled?{data:{invoice_id:1,id:'attempt',cents:750,expires:123}}:{error:true}
  assert.equal(name,'post_invoice_receipt')
  assert.equal(args.p_cents,750)
  return {data:{duplicate:++posts>1}}
 }
}
class Stripe{
 checkout={sessions:{create(params,opts){request=params;assert.equal(opts.idempotencyKey,'devkc-invoice-attempt')
 return {id:'cs_test',status:'open',metadata:params.metadata,livemode:false,url:'https://checkout.stripe.com/test'}}}}
 webhooks={constructEvent(body,sig){if(sig!=='mock')throw Error('bad signature');return event}}
}
const ctx={process:{env},Stripe,randomUUID,getAdminSupabase:()=>db,requireSuperAdmin:noop,defineEventHandler:identity,
 useRuntimeConfig:()=>({public:{supabaseUrl:'https://jwnpjwgjmufxipttjqdp.supabase.co'}}),
 getRouterParam:(_,name)=>name==='id'?1:token,setHeader:noop,createError:identity,
 fetch:async(url,opts)=>{if(url.endsWith('/sendMail'))mail=JSON.parse(opts.body).message;return {ok:true,json:()=>({access_token:'mock'})}},
 getHeader:()=>signature,readRawBody:()=>'mock',auditPaymentSecurity:noop,console:{log:noop,error:noop,warn:noop},
 getMethod:e=>e.method,getRequestURL:e=>e,setResponseHeader:noop,getRequestUser:()=>null,sendRedirect:()=>401}
function run(path,names){
 let code=stripTypeScriptTypes(readFileSync('server/'+path+'.ts','utf8'))
 .replace(/^import .*$/gm,'').replace(/await import\("stripe"\)/g,'({default:MockStripe})')
 .replace('export default','return').replace(/^export \{.*$/gm,'').replace(/^export /gm,'')
 const result=Function('MockStripe',...Object.keys(ctx),code+(names?'\nreturn {'+names+'}':''))(Stripe,...Object.values(ctx))
 if(names)Object.assign(ctx,result)
 return result
}
run('utils/invoicePdf','buildInvoicePdf,COMPANY_LOGO_JPEG_BASE64')
run('utils/domainEmail','escapeHtml,sendDomainEmail')
run('utils/invoiceGraph','sendApprovedInvoice')
run('utils/onlineInvoice','invoiceDocument,ensureInvoiceLink')
run('utils/invoiceEmail','renderInvoiceEmail')
const email=run('api/admin/accounting/invoices/[id]/email.post')
assert.equal((await email()).delivery,false)
assert.equal(summary.attachment_count,2)
env.DEVKC_INVOICE_GRAPH='approved-only'
await email()
assert(mail.body.content.includes('/invoice/'+token))
assert.equal(Buffer.from(mail.attachments[0].contentBytes,'base64').subarray(0,5).toString(),'%PDF-')
assert.equal(mail.attachments[1].isInline,true)
assert(mail.body.content.includes('$7.50 AUD'))
const sample={customer:'A & B',issued:'2026-12-14',due:'2026-12-28',paid:0,total:10,gst:0.91,stripe:true,number:'QA'}
const unpaid=ctx.renderInvoiceEmail(sample,'https://example.invalid')
assert(unpaid.includes('A &amp; B') && unpaid.includes('28 Dec 2026') && unpaid.includes('$10.00 AUD') && unpaid.includes('View invoice and test payment'))
const paid=ctx.renderInvoiceEmail({...sample,paid:10,settled:true},'https://example.invalid')
assert(paid.includes('Paid in full') && !paid.includes('View invoice and test payment'))
assert(!ctx.renderInvoiceEmail({...sample,stripe:false},'https://example.invalid').includes('test card'))
const guard=run('middleware/storefront-access')
assert.equal(await guard({method:'GET',pathname:'/invoice/'+token}),undefined)
assert.equal(await guard({method:'GET',pathname:'/invoice/bad'}),401)
const checkout=run('api/public/invoice/[token]/checkout.post')
enabled=false
await assert.rejects(checkout(),{statusCode:409})
enabled=true
await checkout()
assert.equal(request.line_items[0].price_data.unit_amount,750)
const webhook=run('api/stripe/webhook.post')
const session={id:'cs_test',metadata:request.metadata,livemode:false,mode:'payment',payment_intent:'pi_test',currency:'aud',amount_total:750,payment_status:'unpaid'}
event={type:'checkout.session.completed',id:'evt_test',created:1800000000,livemode:false,data:{object:session}}
signature='invalid'
await assert.rejects(webhook(),{statusCode:400})
signature='mock'
await webhook()
event.type='checkout.session.async_payment_failed'
await webhook()
assert.equal(posts,0)
event.type='checkout.session.completed'
session.payment_status='paid'
assert.equal((await webhook()).duplicate,false)
assert.equal((await webhook()).duplicate,true)
console.log('Invoice handler tests passed with mocked providers')
