<template>
 <main class="mx-auto max-w-6xl space-y-5 p-4 sm:p-7">
  <NuxtLink class="font-bold text-blue-700" to="/admin/accounting/receivables">← Accounts Receivable</NuxtLink>
  <div class="flex flex-wrap items-center justify-between gap-3">
   <h1 class="text-2xl font-black text-slate-950 sm:text-3xl">Payment reminders</h1>
   <button :disabled="busy" @click="refresh">Refresh</button>
  </div>
  <p class="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">
   <b>DevKC simulation only.</b> The sandbox checks at 9 am Sydney time for invoices 1, 7, 14 and 30 days overdue.
   Missed stages are combined into one reminder. Automatic reminders wait at least three days after the last reminder. No email leaves DevKC.
  </p>
  <p v-if="notice" role="status" class="rounded-lg bg-amber-50 p-3 font-semibold text-amber-950">{{notice}}</p>
  <section v-if="statement" id="statement" class="rounded-xl border bg-white p-5">
   <div class="flex flex-wrap justify-between gap-3">
    <div><strong>Kialla Computers</strong><h2>Statement of outstanding invoices</h2>
     <p>{{statement.customer_name}} · {{fmt(statement.today)}}</p></div>
    <div class="flex gap-2 print:hidden"><button @click="printStatement">Print / Save PDF</button><button @click="statement=null">Close</button></div>
   </div>
   <div class="mt-5 overflow-auto">
    <table class="w-full text-sm">
     <thead><tr><th>Invoice</th><th>Issued</th><th>Due</th><th>Total</th><th>Paid</th><th>Owing</th></tr></thead>
     <tbody><tr v-for="i in statementRows" :key="i.id"><td>{{i.invoice_number}}</td><td>{{fmt(i.invoice_date)}}</td><td>{{fmt(i.due_date)}}</td><td>{{money(i.total)}}</td><td>{{money(i.paid_amount)}}</td><td>{{money(i.balance)}}</td></tr></tbody>
    </table>
   </div>
   <p class="mt-4 text-right font-bold">Overdue {{sum(statementRows.filter(i=>i.days_late>0))}} · Total owing {{sum(statementRows)}} AUD</p>
  </section>
  <template v-else>
   <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
    <button v-for="t in tabs" :key="t" class="text-left" :aria-pressed="tab===t" @click="tab=t;preview=null">
     {{t}} · {{group(t).length}}<strong class="mt-1 block text-lg">{{sum(group(t))}}</strong>
    </button>
   </div>
   <input v-model.trim="query" type="search" aria-label="Find invoice or customer" placeholder="Find invoice or customer" class="w-full rounded-lg border p-3">
   <p v-if="!filtered.length" class="rounded-xl border bg-white p-6">{{busy?'Loading…':'No matching outstanding invoices.'}}</p>
   <article v-for="i in filtered" :key="i.id" class="space-y-3 rounded-xl border bg-white p-4">
    <div class="flex flex-wrap justify-between gap-2">
     <div><h2>{{i.invoice_number}} · {{i.customer_name}}</h2><p class="break-all text-sm text-slate-600">{{i.customer_email || 'No email address'}}</p></div>
     <div class="text-right"><strong class="text-lg">{{money(i.balance)}}</strong>
      <p :class="i.days_late>0?'font-semibold text-red-700':'text-slate-600'">{{i.days_late>0?i.days_late+' days overdue · ':''}}{{i.due_date?'Due '+fmt(i.due_date):'No due date'}}</p></div>
    </div>
    <p class="text-sm text-slate-600">
     <b>{{i.hold==='Snoozed'?'Snoozed until '+fmt(i.resume_on):i.hold || (i.ready?'Ready for next run':i.stage===30?'Schedule complete':'Active')}}</b>
     · {{i.reminder_count}} reminders <span v-if="i.last_reminder">· Last {{fmt(i.last_reminder)}}</span>
    </p>
    <div class="flex flex-wrap gap-2">
     <button :disabled="busy||!!i.hold" @click="act(i,'preview')">Preview reminder</button>
     <button v-if="i.paused||i.resume_on>i.today" :disabled="busy" @click="act(i,'resume')">Resume</button>
     <template v-else>
      <button :disabled="busy" @click="act(i,'snooze')">Snooze 7 days</button>
      <button :disabled="busy" @click="act(i,'pause')">Pause</button>
     </template>
     <button :disabled="busy" @click="statement=i;preview=null">Statement</button>
    </div>
    <div v-if="preview?.id===i.id" class="space-y-3 rounded-lg bg-slate-50 p-4">
     <strong>{{preview.subject}}</strong><p class="break-all text-sm">{{preview.recipient}}</p>
     <p class="whitespace-pre-line text-sm">{{preview.body}}</p>
     <div class="flex gap-2"><button :disabled="busy" @click="act(i,'manual')">Simulate reminder</button><button @click="preview=null">Cancel</button></div>
    </div>
   </article>
   <section class="rounded-xl border bg-white p-4">
    <h2>Recent reminders</h2><p v-if="!history.length">No reminders recorded.</p>
    <p v-for="h in history" :key="h.id" class="mt-2 border-t pt-2 text-sm">{{fmt(h.reminder_day)}} · {{h.accounting_invoices.invoice_number}} · {{money(h.balance)}} · {{h.automatic?'Automatic':'Manual'}} simulation</p>
   </section>
  </template>
 </main>
</template>
<script setup lang="ts">
import {formatSalesDate} from '~~/shared/utils/formatSalesDate'
definePageMeta({layout:'admin',middleware:['admin','superadmin']})
const {adminFetch}=useAdminFetch()
const base='/api/admin/accounting/reminders'
const rows=ref<any[]>([]),history=ref<any[]>([]),busy=ref(false),notice=ref(''),preview=ref<any>(null),statement=ref<any>(null)
const tabs=['Outstanding','Overdue','Paused','Needs review'],tab=ref(tabs[0]),query=ref('')
const fmt=(v:string)=>v?formatSalesDate(v):'—'
const money=(v:number)=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(Number(v))
const sum=(list:any[])=>money(list.reduce((n,i)=>n+Math.round(i.balance*100),0)/100)
function group(t:string){return rows.value.filter(i=>t==='Outstanding'||(t==='Overdue'?i.days_late>0:t==='Paused'?i.paused||i.resume_on>i.today:['No due date','Credit pending','Check email'].includes(i.hold)||i.days_late>=30))}
const filtered=computed(()=>group(tab.value).filter(i=>[i.invoice_number,i.customer_name,i.customer_email].join(' ').toLowerCase().includes(query.value.toLowerCase())))
function customer(i:any){return i.customer_user_id?'user:'+i.customer_user_id:i.customer_email?'email:'+i.customer_email.trim().toLowerCase()+'|'+i.customer_name:'invoice:'+i.id}
const statementRows=computed(()=>statement.value?rows.value.filter(i=>customer(i)===customer(statement.value)):[])
function printStatement(){window.print()}
async function load(){
 const data:any=await adminFetch(base)
 rows.value=data.rows;history.value=data.history;statement.value=null;preview.value=null
}
async function refresh(){
 busy.value=true;notice.value=''
 try{await load()}catch{notice.value='Unable to refresh reminders.'}finally{busy.value=false}
}
async function act(i:any,action:string){
 if(busy.value)return
 busy.value=true;notice.value=''
 try{
  const result:any=await adminFetch(base,{method:'POST',body:{id:i.id,action,...(action==='manual'?{balance:preview.value.balance,due:preview.value.due,recipient:preview.value.recipient}:{})}})
  if(action==='preview'&&!result.skip){preview.value={id:i.id,...result};return}
  notice.value=i.invoice_number+' · '+(result.skip||(result.simulated?'Reminder recorded in the sandbox outbox.':'Reminder settings updated.'))
  await load()
 }catch(e:any){notice.value=e.data?.statusMessage||'Refresh the list to check the latest reminder status.'}
 finally{busy.value=false}
}
onMounted(refresh)
</script>
<style scoped>
button{@apply rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50}
button[aria-pressed=true]{@apply border-blue-700 bg-blue-700 text-white}
h2{@apply text-lg font-bold text-slate-950}
th,td{@apply whitespace-nowrap border-b py-2 pr-4 text-left}th:nth-child(n+4),td:nth-child(n+4){text-align:right}
@media print{@page{size:A4 portrait;margin:14mm}:global(body *){visibility:hidden}#statement,#statement *{visibility:visible}#statement{position:absolute;inset:0 auto auto 0;width:100%;padding:0;border:none}#statement div{overflow:visible}th,td{font-size:10pt;padding-right:5px}}
</style>