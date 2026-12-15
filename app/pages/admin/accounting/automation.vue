<template>
<main class="automation mx-auto max-w-7xl p-4 md:p-8">
 <header class="flex flex-wrap items-center justify-between gap-4">
  <div><NuxtLink to="/admin/accounting" class="text-sm font-bold text-blue-700">← Accounting</NuxtLink>
   <h1 class="mt-2 text-3xl font-black">Business automation</h1>
   <p>Daily at 9 am Sydney time · DevKC simulates email delivery</p></div>
  <div class="flex gap-2"><button :disabled="busy" @click="act('load')">Refresh</button>
   <button class="primary" :disabled="busy||!data.today" @click="act('run',{},'Process due quotes, recurring invoices, enabled supplier drafts and the previous month’s report now?')">Run due tasks</button></div>
 </header>
 <nav class="my-5 flex flex-wrap gap-2" aria-label="Automation sections">
  <button v-for="t in tabs" :key="t" :aria-pressed="tab===t" :class="{selected:tab===t}" :disabled="busy||!data.today" @click="openTab(t)">{{t}}</button>
 </nav>
 <div role="status" v-if="busy||message" class="mb-4 rounded-lg bg-blue-50 p-3 text-blue-900">{{busy?'Working…':message}}</div>
 <div role="alert" v-if="failure" class="mb-4 rounded-lg bg-red-50 p-3 text-red-800">{{failure}}</div>
 <fieldset :disabled="busy" v-if="data.today" class="min-w-0">
 <section v-if="tab==='Quotes'">
  <h2>Quote follow-ups</h2>
  <p>One follow-up after 72 hours and one reminder in the final 48 hours, at least 48 hours apart. Pausing reminders still allows expiry. Extending an expired quote reopens it.</p>
  <div v-for="q in data.quotes" :key="q.qid" class="row">
   <div class="grow"><strong>{{q.ref}} · {{q.customer}}</strong><p>{{q.qid.startsWith('M')?'Manual':'Online'}} · Expires {{date(q.expiry)}} · {{q.action==='Expire'?'Expiry pending':q.action}}</p></div>
   <button v-if="!['Expired','Expire'].includes(q.action)" @click="act('hold',{id:q.qid,paused:!q.paused})">{{q.paused?'Resume':'Pause'}} reminders</button>
   <label>New expiry<input v-model="dates[q.qid]" type="date" :min="q.expiry>data.today?q.expiry:data.today"></label>
   <button :disabled="!dates[q.qid]||dates[q.qid]<=data.today||dates[q.qid]<=q.expiry" @click="act('extend',{id:q.qid,due:dates[q.qid]},'Extend '+q.ref+' to '+date(dates[q.qid])+' and allow a response?')">Extend</button>
  </div>
  <p v-if="!data.quotes?.length">No outstanding or expired quotes.</p>
 </section>
 <section v-else-if="tab==='Recurring invoices'">
  <h2>Managed services</h2>
  <p>Each schedule issues one service invoice using your payment terms. A missed run issues one invoice when resumed and skips older cycles. No automatic charges.</p>
  <form @submit.prevent="schedule" class="my-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
   <label>Customer<input required maxlength="160" v-model.trim="plan.customer"></label>
   <label>Email<input type="email" required maxlength="254" v-model.trim="plan.email"></label>
   <label>Service description<input required maxlength="250" v-model.trim="plan.service"></label>
   <label>AUD including GST<input type="number" step="0.01" min="0.01" max="999999.99" required v-model="plan.amount"></label>
   <label>Frequency<select v-model.number="plan.months"><option value="1">Monthly</option><option value="3">Quarterly</option><option value="12">Annually</option></select></label>
   <label>First invoice<input type="date" required :min="data.today" v-model="plan.due"></label>
   <button class="primary">Create schedule</button>
  </form>
  <h3>Schedules</h3>
  <div class="row" v-for="p in data.plans" :key="p.id">
   <div class="grow"><strong>{{p.customer}} · {{p.service}}</strong><p>{{p.email}} · {{invoiceAmount(p.cents)}} every {{p.months}} month(s)</p>
   <p>{{p.enabled?'Next invoice '+date(p.due):'Paused'}} · Last invoice {{p.number||'—'}}</p></div>
   <button @click="act('billing',{id:p.id,enabled:!p.enabled},p.enabled?'':'Resume billing for '+p.customer+' at the next eligible run?')">{{p.enabled?'Pause':'Resume'}}</button>
  </div>
  <p v-if="!data.plans?.length">No schedules yet.</p>
 </section>

 <section v-else-if="tab==='Statements'">
  <div v-if="!account">
   <h2>Customer statements</h2>
   <label class="my-4 max-w-md">Find a customer<input type="search" placeholder="Name or email" v-model="search"></label>
   <div class="row" v-for="a in customers" :key="a.account">
    <div class="grow"><strong>{{a.customer_name}}</strong><p>{{a.email}} · {{a.invoices}} invoice(s)</p></div>
    <span>{{money(a.owing)}} owing</span><button @click="act('statement',{id:a.account})">View statement</button>
   </div>
   <p v-if="!customers.length">No matching accounts.</p>
  </div>
  <article v-else class="printable">
   <div class="flex flex-wrap items-center justify-between gap-2">
    <div><strong>Kialla Computers</strong><h2>Account statement · {{date(data.today)}}</h2>
    <p>{{account.customer_name}} · {{account.email}}</p></div>
    <div class="flex gap-2 print:hidden"><button @click="account=null">Back</button><button class="primary" @click="printPage">Print / Save PDF</button></div>
   </div>
   <div class="my-5 flex flex-wrap gap-6 rounded-lg bg-slate-50 p-4"><strong>Balance {{money(owing)}}</strong><strong>Overdue {{money(overdue)}}</strong></div>
   <div v-for="i in invoices" :key="i.id" class="break-inside-avoid border-t py-4">
    <div class="flex flex-wrap justify-between gap-2"><strong>{{i.invoice_number}} · {{date(i.invoice_date)}}</strong><strong>{{money(i.total-i.paid_amount)}} owing</strong></div>
    <p>Due {{date(i.due_date)}} · Invoiced {{money(Number(i.total)+sum(i.credits,'offset'))}} · Paid {{money(i.paid_amount)}}</p>
    <p v-for="(p,j) in i.receipts" :key="j">{{date(p.day)}} · Payment · {{p.method}} {{p.ref}} · {{money(p.amount)}}</p>
    <p v-if="Math.round(i.paid_amount*100)>Math.round(sum(i.receipts,'amount')*100)">Payment recorded on invoice · {{i.payment_method}} {{i.payment_reference}} · {{money(i.paid_amount-sum(i.receipts,'amount'))}}</p>
    <p v-for="c in i.credits" :key="c.ref">{{date(c.day)}} · {{c.ref}} · Balance credit {{money(c.offset)}} · Refund {{money(c.amount-c.offset)}}</p>
   </div>
   <p>All amounts in AUD. Refunds returned to the original payment method are shown separately from balance credits.</p>
  </article>
 </section>
 <section v-else-if="tab==='Purchasing'">
  <h2>Supplier replenishment</h2>
  <p>Uses primary supplier prices, local stock, reorder levels and target quantities. Open orders and drafts count towards stock. Products with variants, missing costs or multiple primary suppliers are excluded.</p>
  <p>Enabled suppliers generate drafts daily for your approval. <NuxtLink to="/admin/purchasing/purchase-orders">Review purchase orders →</NuxtLink></p>
  <div v-if="!supplier" class="mt-4">
   <div class="row" v-for="s in data.suppliers" :key="s.id">
    <div class="grow"><strong>{{s.name}}</strong><p>{{s.products}} products · {{money(s.total)}} including GST · {{s.enabled?'Automatic drafts':'Manual'}}</p></div>
    <button :disabled="!s.products" @click="act('preview',{id:s.id})">Preview</button>
    <button @click="act('supplier',{id:s.id,enabled:!s.enabled},s.enabled?'':'Automatically prepare daily draft orders for '+s.name+'? Current estimate '+money(s.total)+'.')">{{s.enabled?'Disable':'Enable'}} daily drafts</button>
   </div>
   <p v-if="!data.suppliers?.length">No active suppliers.</p>
  </div>
  <div v-else>
   <div class="row"><strong class="grow">{{supplier.name}} · {{money(previewTotal)}} including GST</strong>
    <button @click="supplier=null">Back</button>
    <button class="primary" :disabled="!preview.items.length" @click="act('draft',{id:supplier.id,version:preview.version},'Create a draft for '+supplier.name+' totalling '+money(previewTotal)+'? No order will be sent.')">Create draft</button>
   </div>
   <div class="overflow-x-auto"><table><thead><tr><th>Product</th><th>Stock</th><th>On order</th><th>Buy</th><th>Unit ex GST</th><th>Line ex GST</th></tr></thead>
    <tbody><tr v-for="x in preview.items" :key="x.product"><td>{{x.name}}<p>{{x.sku}}</p></td><td>{{x.stock}}</td><td>{{x.ordered}}</td><td>{{x.qty}}</td><td>{{money(x.cost)}}</td><td>{{money(x.ex)}}</td></tr></tbody>
   </table></div>
  </div>
 </section>
 <section v-else-if="tab==='Reports'">
  <div class="flex flex-wrap items-end gap-3 print:hidden">
   <label>Reporting month<input type="month" min="2000-01" :max="data.today.slice(0,7)" v-model="month" @change="report=null;month&&act('report',{month})"></label>
   <button v-if="report" class="primary" @click="printPage">Print / Save PDF</button>
  </div>
  <article v-if="report" class="printable mt-6">
   <strong>Kialla Computers</strong><h2>Monthly performance · {{month.split('-').reverse().join('-')}}</h2>
   <p>Posted journal figures in AUD. Credits are shown for reference and already reflected in the ledger.</p>
   <div class="overflow-x-auto"><table>
    <thead><tr><th>Measure</th><th>Selected month</th><th>Previous month</th><th v-if="report.saved">Snapshot</th></tr></thead>
    <tbody><tr v-for="[k,label] in metrics" :key="k"><th>{{label}}</th><td>{{value(k,report.current[k])}}</td><td>{{value(k,report.prior[k])}}</td><td v-if="report.saved">{{value(k,report.saved.figures[k])}}</td></tr></tbody>
   </table></div>
   <p>{{report.saved?'Snapshot taken '+stamp(report.saved.generated_at):'No saved snapshot for this month.'}} The first daily run each month saves the previous month.</p>
  </article>
  <div v-if="data.reports?.length" class="mt-5 flex flex-wrap gap-2 print:hidden">
   <button v-for="m in data.reports" :key="m" @click="month=m.slice(0,7);report=null;act('report',{month})">{{m.slice(0,7)}}</button>
  </div>
 </section>
 <section v-else>
  <h2>Recent activity</h2><p>Latest 80 events · Sydney time</p>
  <div v-for="(e,j) in data.history" :key="j" class="row">
   <div class="grow"><strong :class="{'text-red-700':e.kind.includes('blocked')}">{{e.kind}} {{e.reference}}</strong><p>{{e.detail}}</p></div>
   <small>{{stamp(e.created_at)}}</small>
  </div>
  <p v-if="!data.history?.length">No tasks processed yet.</p>
 </section>
 </fieldset>
</main>
</template>
<style scoped>
.automation{color:#17243a;font-size:14px}
h2{font-size:1.25rem;font-weight:750}h3{font-size:1rem;font-weight:700}
p{color:#52647b;margin-top:.3rem;overflow-wrap:anywhere}
section{background:white;border:1px solid #dde5ee;border-radius:16px;padding:clamp(14px,3vw,28px)}
.row{display:flex;align-items:center;flex-wrap:wrap;gap:14px;border-top:1px solid #e4ebf2;padding:16px 0;margin-top:10px}
.grow{min-width:0;overflow-wrap:anywhere}
button,input,select{padding:9px 13px;border-radius:9px;border:1px solid #cdd8e7;background:white;font:inherit}
input,select{display:block;width:100%;margin-top:5px;font-weight:400}
button,label,a{font-weight:650}button,a{color:#1954ac}button:hover{background:#edf4ff}
button.primary,button.selected{background:#164ea9;color:white;border-color:#164ea9}
button:disabled{opacity:.5;cursor:default}
table{width:100%;margin:16px 0;text-align:left;font-variant-numeric:tabular-nums}
th,td{padding:12px;border-bottom:1px solid #e4ebf2}th{background:#f5f8fb}
@media print{@page{size:A4 portrait;margin:14mm}:global(body *){visibility:hidden}.printable,.printable *{visibility:visible}.printable{position:absolute;inset:0 auto auto 0;width:100%;margin:0}.printable div{overflow:visible}}
</style>
<script setup lang="ts">
import {formatSalesDate} from '~~/shared/utils/formatSalesDate'
definePageMeta({layout:'admin',middleware:['admin','superadmin']})
const {adminFetch}=useAdminFetch()
const dialog=useAppDialog()
const tabs=['Quotes','Recurring invoices','Statements','Purchasing','Reports','Activity']
const tab=ref(tabs[0]),busy=ref(false),message=ref(''),failure=ref('')
const data=ref<any>({}),dates=reactive<Record<string,string>>({})
const account=ref<any>(),invoices=ref<any[]>([]),search=ref('')
const supplier=ref<any>(),preview=ref<any>(),month=ref(''),report=ref<any>()
const plan=reactive({customer:'',email:'',service:'',months:1,due:'',amount:'',id:''})
const money=(n:number)=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(Number(n))
const invoiceAmount=(cents:number)=>money(cents/100)
const date=(s:string)=>s?formatSalesDate(s):'—'
const stamp=(s:string)=>new Date(s).toLocaleString('en-AU',{timeZone:'Australia/Sydney'})
const customers=computed(()=>(data.value.accounts||[]).filter((a:any)=>[a.customer_name,a.email].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())))
const previewTotal=computed(()=>preview.value?.items.reduce((n:number,i:any)=>n+Math.round(i.ex*100)+Math.round(Math.round(i.ex*100)/10),0)/100||0)
const metrics=[['revenue','Revenue'],['expenses','Expenses'],['profit','Net profit'],['credits','Posted credits'],['orders','Shop orders'],['invoices','Invoices'],['customers','Billed customers']]
const value=(key:string,v:number)=>['orders','invoices','customers'].includes(key)?v:money(v)
function printPage(){window.print()}
const sum=(rows:any[],key:string)=>rows.reduce((total,x)=>total+Math.round(100*Number(x[key])),0)/100
const owing=computed(()=>sum(invoices.value,'total')-sum(invoices.value,'paid_amount'))
const overdue=computed(()=>invoices.value.reduce((n,i)=>n+(i.due_date&&i.due_date<data.value.today?Math.round((i.total-i.paid_amount)*100):0),0)/100)
async function act(op:string,params:any={},question=''){
 if(busy.value)return
 if(question && !await dialog.confirm(question,{title:'Confirm action',confirmText:'Continue'}))return
 busy.value=true;failure.value='';message.value=''
 try{
  const result:any=await adminFetch('/api/admin/accounting/automation',{method:'POST',body:{op,...params}})
  if(op==='statement'){invoices.value=result;account.value=data.value.accounts.find((a:any)=>a.account===params.id);return}
  if(op==='report'){report.value=result;return}
  if(op==='preview'){preview.value=result;supplier.value=data.value.suppliers.find((s:any)=>s.id===params.id);return}
  data.value=result
  if(op!=='load')message.value=result.notice
  supplier.value=null;preview.value=null;account.value=null;report.value=null
  month.value ||= result.today.slice(0,7)
  if(op==='plan'||!plan.id)Object.assign(plan,{customer:'',email:'',service:'',amount:'',due:result.today,id:crypto.randomUUID()})
  if(op==='extend')delete dates[params.id]
 } catch(e:any){failure.value=e?.data?.statusMessage||'Unable to load automation. Please refresh.'}
 finally{busy.value=false}
 if(op!=='report'&&!failure.value&&tab.value==='Reports')await act('report',{month:month.value})
}
function openTab(t:string){
 tab.value=t;failure.value='';message.value=''
 if(t==='Reports')act('report',{month:month.value})
}
function schedule(){
 const cents=Math.round(Number(plan.amount)*100)
 act('plan',{...plan,cents},'Issue '+invoiceAmount(cents)+' including GST for '+plan.customer+' every '+plan.months+' month(s) from '+date(plan.due)+'? No automatic payment will be taken.')
}
onMounted(()=>act('load'))
</script>