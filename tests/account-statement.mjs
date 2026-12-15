// Run from devshop root with Node 22.13+ using node tests/account-statement.mjs
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const code=path=>stripTypeScriptTypes(readFileSync(path,'utf8').replace(/^import .*$/gm,'').replace(/^export (?:default )?/gm,''))
const formatSalesDate=new Function(code('shared/utils/formatSalesDate.ts')+';return formatSalesDate')()
const pdf=new Function('formatSalesDate',code('server/utils/invoicePdf.ts')+';return {buildInvoicePdf,encodeInvoicePages,COMPANY_LOGO_JPEG_BASE64}')(formatSalesDate)
const docs=new Function('formatSalesDate','encodeInvoicePages','escapeHtml',code('server/utils/accountStatement.ts')+';return {statementData,statementPdf,statementEmail}')(formatSalesDate,pdf.encodeInvoicePages,s=>s.replaceAll('<','&lt;'))
const invoice={invoice_number:'INV-KC-01007',invoice_date:'2026-12-14',due_date:'2026-12-28',customer_name:'(Test) <Co>',customer_email:'customer@example.invalid',total:120,paid_amount:10,receipts:[{day:'2026-12-15',amount:10,method:'EFT'}],credits:[{day:'2026-12-16',amount:15,offset:5,ref:19}]}
const paid={...invoice,invoice_number:'INV-KC-01008',paid_amount:120,credits:[],receipts:[]}
const data=(rows,open=false)=>docs.statementData(rows,'2026-12-29',open)
const doc=data([invoice,paid])
assert.equal(doc.lines[0].invoiced,'$125.00')
assert.equal(doc.balance,'$110.00')
assert.equal(doc.overdue,'$110.00')
assert.match(doc.lines[0].details.join(' '),/CN-19.*Refunded \$10.00/)
assert.equal(data([invoice,paid],true).lines.length,1)
assert.equal(data([paid],true),null)
assert.equal(data([invoice,{...paid,customer_email:'other@example.invalid'}]).email,'')
assert.equal(data([{...paid,customer_email:null}]).email,'')
assert(!docs.statementEmail(doc).includes('<Co>'))
const bytes=docs.statementPdf(data(Array.from({length:100},(_,i)=>({...invoice,invoice_number:'INV-'+i}))))
const raw=bytes.toString('latin1')
assert(raw.startsWith('%PDF-1.4'))
assert(raw.includes('(INV-99)'))
assert(raw.includes('(Page 2 of '))
assert.equal(raw.slice(Number(raw.match(/startxref\n(\d+)/)[1]),Number(raw.match(/startxref\n(\d+)/)[1])+4),'xref')
for(const terms of [7,14,30]){
 const [a,b,c]=terms===30?[30,60,90]:[7,14,30]
 const today='2026-12-29'
 for(const [days,index] of [[-1,0],[0,0],[1,0],[a-1,0],[a,1],[b-1,1],[b,2],[c-1,2],[c,3],[365,3]]){
   const invoice_date=new Date(Date.parse(today)-days*86400000).toISOString().slice(0,10)
   const due_date=new Date(Date.parse(invoice_date)+terms*86400000).toISOString().slice(0,10)
   const x=docs.statementData([{...invoice,invoice_date,due_date},paid],today,false,terms)
   assert.equal(x.lines[0].late,Math.max(0,days-terms))
   assert.equal(x.ageing.length,4)
   assert.equal(x.ageing[index].value,'$110.00')
   assert.equal(x.ageing.filter(z=>z.value!=='$0.00').length,1)
   assert.equal(x.overdue,days>terms?'$110.00':'$0.00')
   assert(docs.statementEmail(x).includes(c+' Days+'))
   assert(docs.statementPdf(x).toString('latin1').includes(c+' Days+'))
 }
}
assert.equal(data([{...invoice,due_date:null}]).ageing[2].value,'$110.00')
const sample=docs.statementData([['12',120],['11',250],['10',180],['09',350]].map(([month,total])=>{
 const invoice_date='2026-'+month+'-10'
 const due_date=new Date(Date.parse(invoice_date)+30*86400000).toISOString().slice(0,10)
 return {...invoice,invoice_date,due_date,total,paid_amount:0,credits:[],receipts:[]}
}),'2026-12-16',false,30)
assert.deepEqual(sample.ageing.map(b=>b.value),['$120.00','$250.00','$180.00','$350.00'])
assert.equal(sample.overdue,'$780.00')
assert.equal(sample.balance,'$900.00')
let rows=[invoice],mail,saved=null
const handler=new Function('deps','const {'+['createHash','requireSuperAdmin','assertRefundSandbox','getAdminSupabase','setHeader','readBody','createError','statementData','statementPdf','statementEmail','COMPANY_LOGO_JPEG_BASE64','sendDomainEmail','sendApprovedInvoice','defineEventHandler','process'].join(',')+'}=deps;return '+code('server/api/admin/accounting/statement.post.ts').trim())({
 ...docs,createHash,requireSuperAdmin:()=>({id:'admin'}),assertRefundSandbox:()=>{},setHeader:()=>{},readBody:b=>b,
 createError:e=>e,defineEventHandler:fn=>fn,process:{env:{}},getAdminSupabase:()=>({rpc:()=>({data:rows}),from:()=>({select(){return this},eq(){return this},maybeSingle:()=>({data:{days:saved}}),single:()=>({data:{terms_days:14}}),upsert:v=>{saved=v.days;return {}}})}),
 COMPANY_LOGO_JPEG_BASE64:pdf.COMPANY_LOGO_JPEG_BASE64,sendDomainEmail:x=>{mail=x},sendApprovedInvoice:()=>assert.fail()
})
const preview=await handler({action:'preview',account:'test'})
const body={account:'test',action:'send',version:preview.version,email:'redirect@example.invalid'}
await handler({...body,action:'terms',days:30})
assert.equal((await handler({action:'preview',account:'test'})).terms,30)
await assert.rejects(handler(body),{statusCode:409})
saved=null
rows=[{...invoice,paid_amount:25}]
await assert.rejects(handler(body),{statusCode:409})
rows=[{...invoice,customer_email:'changed@example.invalid'}]
await assert.rejects(handler(body),{statusCode:409})
assert.equal(mail,undefined)
rows=[invoice]
await handler(body)
assert.equal(mail.to.address,invoice.customer_email)
assert.equal(mail.attachments.length,1)
assert.equal(mail.attachments[0].content.toString('base64'),preview.pdf)
console.log('Statement layout, totals, recipient, stale preview and attachment checks passed')
