import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const source=name=>stripTypeScriptTypes(readFileSync('server/utils/'+name+'.ts','utf8').replace(/^import .*$/gm,'').replace(/^export \{.*$/gm,'').replaceAll('export ',''))
const credit={number:200,posted_at:'2026-12-15',email_state:'queued',cents:1250,gst:1.14,
 accounting_invoices:{invoice_number:'INV-QA',customer_name:'Demo',customer_email:'demo@example.invalid'},
 credit_items:[{qty:1,kind:'return',cents:1000,accounting_invoice_lines:{description:'Keyboard'}},{qty:0,kind:'adjustment',cents:250,accounting_invoice_lines:{description:'Mouse'}}],
 product_credit_parts:[{method:'Stripe',cents:1250}]}
const outbox=new Map()
const db={from:table=>({select(){return this},eq(){return this},not(){return this},single:async()=>({data:credit}),
 update(v){Object.assign(credit,v);return this},in:async()=>({}),
 async upsert(row,opts){assert.equal(table,'devkc_email_outbox');assert.equal(opts.onConflict,'credit_id');assert.ok(opts.ignoreDuplicates);outbox.set(row.credit_id,row);return {}}
})}
const api=new Function('getAdminSupabase','useRuntimeConfig','formatSalesDate',source('invoicePdf')+'\n'+source('domainEmail')+'\n'+source('creditDelivery')+'\nreturn {creditDocument,deliverCredit}')(()=>db,()=>({public:{supabaseUrl:'https://jwnpjwgjmufxipttjqdp.supabase.co'}}),()=>'15-12-2026')
const doc=await api.creditDocument('qa')
const pdf=doc.pdf.toString('latin1')
for(const label of ['%PDF','CREDIT NOTE','CN-200','INV-QA','Keyboard','Mouse','12.50','1.14','%%EOF'])assert.ok(pdf.includes(label),label)
await Promise.all([api.deliverCredit('qa'),api.deliverCredit('qa')])
assert.equal(credit.email_state,'simulated');assert.equal(outbox.size,1);assert.equal(outbox.get('qa').attachment_count,1)
credit.email_state='queued';credit.accounting_invoices.customer_email=''
assert.equal(await api.deliverCredit('missing'),'failed')
assert.equal(outbox.size,1)
console.log('Credit PDF, original invoice, GST, outbox replay and missing email passed')
