<template>
<main class="mx-auto max-w-[850px] p-6">
<div class="print:hidden mb-5 flex items-center gap-4"><NuxtLink to="/admin/accounting/refunds" class="rounded-lg border px-4 py-2 font-semibold">Back to credit notes</NuxtLink><button v-if="note" class="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700" @click="printNote">Print / Save PDF</button></div>
<p v-if="error" role="alert">{{error}}</p><p v-else-if="!note">Loading…</p>
<template v-if="note?.parts">
 <StripeRefundStatus v-for="part in note.parts.filter((p:any)=>p.method==='Stripe')" :key="part.confirmation" :part="part" :number="note.number" :requested="note.created_at" :posted="note.posted_at"/>
</template>
<div v-if="note?.items" class="print:hidden mb-4 flex flex-wrap items-center gap-4 rounded-lg bg-slate-50 p-3">
 <button class="font-bold text-blue-700" @click="downloadPdf">Download credit PDF</button>
 <span>{{note.email==='simulated'?'PDF email simulated in DevKC':note.email?'PDF email '+note.email:'Historical credit'}}</span>
 <button v-if="['failed','queued'].includes(note.email)" :disabled="retrying" class="font-bold text-blue-700" @click="retryEmail">Retry PDF email</button>
 <span role="status">{{mailStatus}}</span>
</div>
<article v-if="note" id="credit-document" class="credit-paper">
<header class="credit-header"><img :src="note.logo" alt="Kialla Computers logo"/><div class="company"><h1>KIALLA COMPUTERS</h1><p>Computer Sales, Service &amp; ICT Solutions</p></div><div class="doc-type">CREDIT NOTE<br/><small>SANDBOX DRAFT</small></div></header>
<div class="metadata"><div><b>Credit note: {{note.number}}</b><p>Original invoice: {{note.invoice.invoice_number}}</p><p v-if="note.refund.order_id">Order: #{{note.refund.order_id}}</p></div><div>Date: {{formatDate(note.refund.refund_date)}}</div></div>
<section class="customer"><h2>CREDIT TO</h2><p>{{note.invoice.customer_name || 'Customer'}}</p></section>
<section class="customer"><h2>CREDIT DETAILS</h2><template v-if="note.parts"><p class="reference" v-for="part in note.parts" :key="part.confirmation">{{part.method}} · {{money(part.cents/100)}} · {{part.confirmation}}</p></template><template v-else><p>Payment method: Stripe</p><p class="reference">Refund reference: {{note.refund.stripe_refund_id}}</p></template></section>
<table class="credit-table"><thead><tr><th>DESCRIPTION</th><th>{{note.items?"INCL. GST (AUD)":"AMOUNT (AUD)"}}</th></tr></thead><tbody><tr v-for="item in note.items" :key="item.line_id"><td>{{item.kind==='return'?'Return × '+item.qty:'Price adjustment'}} · {{item.accounting_invoice_lines.description}}</td><td>{{money(item.cents/100)}}</td></tr><tr v-if="!note.items?.length"><td>{{note.description || ('Payment refund against '+note.invoice.invoice_number)}}</td><td>{{money(Number(note.refund.amount)-Number(note.refund.gst_amount))}}</td></tr></tbody></table>
<div class="totals"><div><span>Subtotal (excl. GST)</span><span>{{money(Number(note.refund.amount)-Number(note.refund.gst_amount))}}</span></div><div><span>GST adjustment</span><span>{{money(note.refund.gst_amount)}}</span></div><div class="total"><span>TOTAL CREDIT</span><span>{{money(note.refund.amount)}}</span></div></div>
<footer><p>Thank you for choosing Kialla Computers.</p><p>Please retain this credit note with your original invoice.</p><p class="draft">Sandbox draft only — not a tax adjustment note. {{note.restock?'Returned to stock.':'Stock unchanged.'}}</p></footer>
</article>
<section v-if="note" class="print:hidden mt-5 rounded border p-4"><button class="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700" @click="preview">Preview customer notification</button><div v-if="notification" class="mt-3"><b>{{notification.subject}}</b><pre class="whitespace-pre-wrap font-sans">{{notification.body}}</pre></div></section>
</main></template>
<script setup lang="ts">
import {formatSalesDate} from "~~/shared/utils/formatSalesDate"
definePageMeta({layout:"admin",middleware:["admin","superadmin"]});
const {adminFetch}=useAdminFetch();const route=useRoute();const note=ref<any>(null),error=ref("");
const money=(v:any)=>new Intl.NumberFormat("en-AU",{style:"currency",currency:"AUD"}).format(Number(v));
const notification=ref<any>(null);
const retrying=ref(false),mailStatus=ref('')
async function retryEmail(){
 retrying.value=true
 try{
 const result:any=await adminFetch('/api/admin/accounting/refunds',{method:'POST',body:{id:route.query.credit,action:'email'}})
 note.value.email=result.email
 mailStatus.value=result.email==='simulated'?'Recorded in sandbox outbox.':'Check the invoice email address.'
 }catch{mailStatus.value='Email retry unavailable.'}finally{retrying.value=false}
}
async function downloadPdf(){
 try{
 const blob=await adminFetch<Blob>('/api/admin/accounting/refunds/credit-pdf?credit='+encodeURIComponent(String(route.query.credit)),{responseType:'blob'})
 const link=document.createElement('a')
 link.href=URL.createObjectURL(blob);link.download=note.value.number+'.pdf';link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),30000)
 }catch{mailStatus.value='Credit PDF unavailable.'}
}
async function preview(){if(note.value.parts){notification.value={subject:'Credit note '+note.value.number,body:'Your credit of '+money(note.value.refund.amount)+' has been applied to invoice '+note.value.invoice.invoice_number+'. Your credit note is attached. '+note.value.parts.map((p:any)=>p.method+' '+money(p.cents/100)).join(', ')};return}try{notification.value=await adminFetch("/api/admin/accounting/refunds/notification-preview?id="+encodeURIComponent(String(route.query.id||"")));}catch{error.value="Unable to load notification preview.";}}
function formatDate(v:string){return formatSalesDate(v);}
function printNote(){window.print()}
onMounted(async()=>{try{note.value=await adminFetch("/api/admin/accounting/refunds/credit-note?"+(route.query.credit?"credit=":"id=")+encodeURIComponent(String(route.query.credit||route.query.id||"")));}catch{error.value="Unable to load credit note.";}});
</script>
<style scoped>
.credit-paper{background:white;color:#111;font-family:Helvetica,Arial,sans-serif;font-size:13px;line-height:1.5;box-sizing:border-box;width:100%;max-width:210mm;margin-inline:auto;padding:16mm;min-height:297mm;border:1px solid #ddd;box-shadow:0 2px 10px #0000000d}
.credit-header{display:flex;align-items:flex-start;gap:18px;border-bottom:1px solid #222;padding-bottom:18px;margin-bottom:24px}
.credit-header img{width:85px;height:85px;object-fit:contain}.company{flex:1}.company h1{font-size:25px;font-weight:700;line-height:1.2;margin:6px 0 8px}.company p{font-size:12px}.doc-type{font-weight:700;text-align:right;white-space:nowrap}.doc-type small{font-size:10px;color:#555}
.metadata{display:flex;justify-content:space-between;gap:16px;margin-bottom:28px}.customer{margin-bottom:22px}.customer h2{font-size:13px;font-weight:700;margin-bottom:8px}.reference{overflow-wrap:anywhere}
.credit-table{width:100%;border-collapse:collapse;margin-top:26px}.credit-table th,.credit-table td{padding:10px 0;border-bottom:1px solid #222;text-align:left}.credit-table th:last-child,.credit-table td:last-child{text-align:right;white-space:nowrap}.totals{width:min(100%,300px);margin:22px 0 36px auto}.totals div{display:flex;justify-content:space-between;gap:12px;padding:5px 0}.totals .total{border-top:1px solid #222;margin-top:8px;padding-top:10px;font-weight:700;font-size:16px}footer{font-size:12px}.draft{margin-top:18px;color:#555;font-size:10px}
@media(max-width:600px){.credit-paper{padding:20px;min-height:0}.credit-header{flex-wrap:wrap}.company h1{font-size:20px}.doc-type{text-align:left}.metadata{flex-wrap:wrap}}
@media print{ @page{size:A4 portrait;margin:12mm} :global(body *){visibility:hidden} #credit-document,#credit-document *{visibility:visible} #credit-document{position:absolute;left:0;top:0;width:186mm;max-width:186mm;min-height:0;margin:0;padding:0;border:0;box-shadow:none} }
</style>