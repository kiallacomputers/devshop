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
let rows=[invoice],mail
const handler=new Function('deps','const {'+['createHash','requireSuperAdmin','assertRefundSandbox','getAdminSupabase','setHeader','readBody','createError','statementData','statementPdf','statementEmail','COMPANY_LOGO_JPEG_BASE64','sendDomainEmail','sendApprovedInvoice','defineEventHandler','process'].join(',')+'}=deps;return '+code('server/api/admin/accounting/statement.post.ts').trim())({
 ...docs,createHash,requireSuperAdmin:()=>({id:'admin'}),assertRefundSandbox:()=>{},setHeader:()=>{},readBody:b=>b,
 createError:e=>e,defineEventHandler:fn=>fn,process:{env:{}},getAdminSupabase:()=>({rpc:()=>({data:rows})}),
 COMPANY_LOGO_JPEG_BASE64:pdf.COMPANY_LOGO_JPEG_BASE64,sendDomainEmail:x=>{mail=x},sendApprovedInvoice:()=>assert.fail()
})
const preview=await handler({action:'preview',account:'test'})
const body={account:'test',action:'send',version:preview.version,email:'redirect@example.invalid'}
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
