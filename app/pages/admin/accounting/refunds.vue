<template>
<main class="admin-content mx-auto max-w-5xl space-y-5">
 <NuxtLink to="/admin/accounting/invoices" class="font-bold text-blue-700">← Sales &amp; Invoices</NuxtLink>
 <h1 class="text-3xl font-black">{{search?'Apply Credit':'Credit Notes'}}</h1>
 <p class="text-slate-600">Sandbox only · Credits reduce the outstanding balance first. Any refund goes to the original payment source.</p>
 <section v-if="!search">
  <label>Search credit notes<input v-model.trim="term" placeholder="Credit number, invoice or customer"></label>
  <p v-if="busy">Loading…</p>
  <p v-else-if="!matches.length && !message">No matching credits. Open an invoice to apply a credit.</p>
  <NuxtLink v-for="c in matches" :key="c.url" :to="c.url" class="flex flex-wrap justify-between gap-2 border-b py-4">
   <span><strong class="text-blue-700">{{c.number}} · {{c.invoice_number}}</strong><br>{{c.customer_name}} · {{formatSalesDate(c.date)}}</span>
   <span class="text-right">{{c.kind}} · {{money(c.amount*100)}}<br><strong class="text-blue-700">{{c.posted?'View / print':'Review pending credit'}}</strong></span>
  </NuxtLink>
 </section>
 <div id="stripe-progress" v-if="processing" role="status" class="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-blue-950">
  <span class="h-5 w-5 shrink-0 rounded-full border-2 border-blue-700 border-r-transparent motion-safe:animate-spin"></span>
  <strong>{{processing}}</strong>
 </div>
 <p v-if="message" role="status" class="rounded-lg bg-amber-50 p-3 text-amber-950">{{message}}</p>
 <template v-if="data">
  <section>
   <h2>{{data.invoice.invoice_number}} · {{data.invoice.customer_name}}</h2>
   <p>Paid {{money(data.invoice.paid_amount*100)}} · Credited or reserved {{money(used)}} · Available {{money(available)}}</p>
   <div v-for="s in data.sources" :key="s.source" class="break-all text-sm text-slate-600">{{s.method}} · {{s.original_ref || s.source}} · {{money(s.original_cents)}}</div>
   <p v-if="data.blocked" class="rounded-lg bg-amber-50 p-3">{{data.blocked}}</p>
  </section>
  <form v-if="!data.blocked && !pending && available>0" @submit.prevent="submit">
   <fieldset class="space-y-4 rounded-xl border bg-white p-5" :disabled="busy">
    <label>Product or service
     <select v-model="lineId" @change="reset">
      <option v-for="l in data.lines" :value="l.line_id" :key="l.line_id" :disabled="!l.remaining || !l.units">{{l.description}} · {{money(l.remaining)}} left</option>
     </select>
    </label>
    <template v-if="line">
     <p>{{line.units}} of {{line.quantity}} units retained · Original {{money(line.original_cents)}} · Remaining {{money(line.remaining)}}</p>
     <div class="flex flex-wrap gap-4">
      <label><input type="radio" v-model="kind" value="return" @change="reset"> Product return</label>
      <label><input type="radio" v-model="kind" value="adjustment" @change="reset"> Price adjustment</label>
     </div>
     <template v-if="kind==='return'">
      <label>Quantity returned<input v-model.number="qty" type="number" min="1" :max="line.units" required></label>
      <label v-if="line.can_restock"><input v-model="restock" type="checkbox"> Return {{qty}} to saleable stock</label>
      <p v-else class="text-sm">No eligible stock issue for this item. Stock will stay unchanged.</p>
     </template>
     <template v-else>
      <div class="grid gap-3 sm:grid-cols-2">
       <label>Reduction type<select v-model="unit" @change="amount=''"><option value="aud">Dollar amount</option><option value="pct">Percentage of remaining value</option></select></label>
       <label>{{unit==='pct'?'Percentage (%)':'Reduction (AUD)'}}<input v-model="amount" type="number" min="0.01" step="0.01" :max="unit==='pct'?99.99:line.remaining/100" required></label>
      </div>
      <p>The customer keeps the product. Stock stays unchanged.</p>
     </template>
     <label>Reason<input v-model.trim="reason" maxlength="300" required placeholder="Reason for this credit"></label>
     <div class="rounded-xl bg-blue-50 p-4">
      <h2>Credit {{money(cents)}}</h2>
      <p>Revised line total {{money(Math.max(0,line.remaining-cents))}}</p>
      <p v-for="a in allocation" :key="a.source">{{a.method}} · {{a.original_ref||a.source}} · {{money(a.amount)}}</p>
      <p v-if="cents && !valid" role="alert">Check the refund amount against the remaining balance. Adjustments must leave a positive value.</p>
     </div>
     <button :disabled="!valid || !reason">Review credit</button>
    </template>
    <p v-else>No refundable product lines remain.</p>
   </fieldset>
  </form>
  <section>
   <h2>Credit history</h2>
   <p v-if="!data.credits.length && !data.legacy.length">No credits recorded.</p>
   <p v-for="r in data.legacy" :key="r.id"><NuxtLink class="underline" :to="'/admin/accounting/credit-note?id='+r.id">Previous credit #{{r.id}}</NuxtLink> · {{money(r.amount*100)}} · {{r.stripe_refund_id}}</p>
   <article v-for="c in data.credits" :key="c.id" class="space-y-2 border-t py-3">
    <b>{{c.kind==='return'?'Return × '+c.qty:'Price adjustment'}} · {{money(c.cents)}} · {{description(c.line_id)}}</b>
    <p>{{formatSalesDate(c.created_at)}} · {{c.reason}} · {{c.posted_at?'Posted':'Pending'}} {{c.restock?'· Return to stock':''}}</p>
    <div v-for="p in c.product_credit_parts" :key="p.id" class="break-words text-sm">
     <StripeRefundStatus v-if="p.method==='Stripe'" :part="p" :number="'CN-'+c.number" :requested="c.created_at" :posted="c.posted_at"/>
     <span v-else>{{p.method}} · {{money(p.cents)}} · Original {{p.original_ref||p.source}} · {{p.confirmation||'Awaiting confirmation'}}</span>
     <form v-if="!p.confirmation && p.method!=='Stripe' && !needsCard(c)" class="mt-2 flex flex-wrap items-end gap-2" @submit.prevent="confirmManual(c,p)">
      <label>Original-method refund reference<input required maxlength="150" v-model.trim="refs[p.id]" :disabled="busy"></label>
      <button :disabled="busy || !refs[p.id]">Confirm {{p.method}} refund</button>
     </form>
    </div>
    <button v-if="needsCard(c)" :disabled="busy" @click="retry(c)">Check or retry same Stripe refund</button>
    <NuxtLink v-if="c.posted_at" class="font-bold text-blue-700 underline" :to="'/admin/accounting/credit-note?credit='+c.id">View credit note CN-{{c.number}}</NuxtLink>
   </article>
  </section>
  <details v-if="data.invoice.order_id" class="bg-white p-4">
   <summary class="cursor-pointer font-bold" @click="history">Stripe history and reconciliation</summary>
   <p v-for="r in stripeRows" :key="r.id">{{r.id}} · {{money(r.amount_cents)}} · {{r.status}}
    <button v-if="r.status==='succeeded'&&!r.posted" :disabled="busy" @click="reconcile(r.id)">Reconcile</button>
   </p>
  </details>
 </template>
</main>
</template>
<script setup lang="ts">
import {formatSalesDate} from '~~/shared/utils/formatSalesDate'
definePageMeta({key:route=>route.fullPath,layout:'admin',middleware:['admin','superadmin']})
const {adminFetch}=useAdminFetch(),dialog=useAppDialog()
const route=useRoute(),term=ref(''),notes=ref<any[]>([])
const matches=computed(()=>notes.value.filter(c=>[c.number,c.invoice_number,c.customer_name,c.kind].join(' ').toLowerCase().includes(term.value.toLowerCase())))
const search=ref(String(route.query.invoice||'')),busy=ref(false),message=ref(''),data=ref<any>(null),lineId=ref(0),kind=ref('return'),qty=ref(1)
const amount=ref<string|number>(''),unit=ref('aud'),reason=ref(''),restock=ref(false),refs=ref<Record<string,string>>({}),stripeRows=ref<any[]>([])
const base='/api/admin/accounting/refunds'
const money=(c:number)=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(c/100)
const line=computed(()=>data.value?.lines.find((l:any)=>l.line_id===lineId.value))
const description=(id:number)=>data.value.lines.find((l:any)=>l.line_id===id)?.description
const pending=computed(()=>data.value.credits.some((c:any)=>!c.posted_at))
const needsCard=(c:any)=>c.product_credit_parts.some((p:any)=>p.method==='Stripe'&&!p.confirmation)
const used=computed(()=>data.value.credits.reduce((n:number,c:any)=>n+c.cents,0)+data.value.legacy.reduce((n:number,r:any)=>n+Math.round(r.amount*100),0))
const available=computed(()=>Math.max(0,Math.round(data.value.invoice.total*100)-used.value+data.value.credits.filter((c:any)=>c.posted_at).reduce((n:number,c:any)=>n+c.product_credit_parts.filter((p:any)=>p.method==="Invoice balance").reduce((a:number,p:any)=>a+p.cents,0),0)))
const cents=computed(()=>kind.value==='return'?Math.round(line.value.remaining*qty.value/line.value.units):
 unit.value==='pct'?Math.round(line.value.remaining*Math.round(Number(amount.value)*100)/10000):Math.round(Number(amount.value)*100))
const valid=computed(()=>cents.value>0 && cents.value<=available.value && (kind.value==='return'?qty.value<=line.value.units && Number.isInteger(qty.value):cents.value<line.value.remaining))
const allocation=computed(()=>{
 let left=cents.value
 return data.value.sources.map((s:any)=>{const amount=Math.min(left,s.available);left-=amount;return {...s,amount}}).filter((p:any)=>p.amount>0)
})
function reset(){qty.value=1;amount.value='';restock.value=false;reason.value=''}
async function refresh(){
 data.value=null;stripeRows.value=[];reset()
 const d:any=await adminFetch(base+'?sale='+encodeURIComponent(search.value))
 lineId.value=d.lines.find((l:any)=>l.remaining>0&&l.units>0)?.line_id||0
 data.value=d
}
async function lookup(){
 if(busy.value)return
 busy.value=true;message.value=''
 try{await refresh()}catch(e:any){message.value=e.data?.statusMessage||'Unable to load this sale.'}finally{busy.value=false}
}
const processing=ref('')
let progressTimer:ReturnType<typeof setInterval>
let checking=false
async function checkProgress(){
 if(checking || document.hidden || busy.value || !data.value?.credits.some(needsCard))return
 const before=data.value
 checking=true
 try{
  const next:any=await adminFetch(base+'?sale='+encodeURIComponent(search.value))
  if(data.value!==before || busy.value)return
  if(!next.credits.some(needsCard)){
    message.value=next.credits.some((c:any)=>!c.posted_at)?'Stripe confirmed. Check the remaining payment methods.':'Stripe refund confirmed and credit posted.'
    lineId.value=next.lines.find((l:any)=>l.remaining>0&&l.units>0)?.line_id||0
    reset()
  }
  data.value=next
 }catch{if(!busy.value)message.value='Unable to refresh Stripe status. Check again before retrying.'}
 finally{checking=false}
}
onMounted(()=>{progressTimer=setInterval(checkProgress,5000)})
onBeforeUnmount(()=>clearInterval(progressTimer))
async function send(body:any,prompt:string){
 if(busy.value)return
 busy.value=true
 try{
  if(!await dialog.confirm(prompt,{title:'Confirm sandbox credit',confirmText:'Confirm credit'}))return
  const card=body.action==='reserve'?allocation.value.find((a:any)=>a.method==='Stripe'):null
  processing.value=card?'Processing '+money(card.amount)+' Stripe refund to the original payment…':body.action==='retry'?'Checking the original Stripe refund…':''
  message.value=processing.value?'':'Processing…'
  if(processing.value){await nextTick();document.getElementById('stripe-progress')?.scrollIntoView({block:'center'})}
  const result:any=await adminFetch(base,{method:'POST',body})
  message.value=processing.value && result.status==='posted'?'Stripe refund confirmed and credit posted.':'Credit status — '+result.status
  await refresh()
 }catch(e:any){
  message.value=(e.data?.statusMessage||'Outcome uncertain.')+' Check history before retrying.'
  try{await refresh()}catch{data.value=null}
 }finally{processing.value='';busy.value=false}
}
function submit(){
 if(!valid.value||!reason.value)return
 const sources=allocation.value.map((a:any)=>money(a.amount)+' via '+a.method).join(', ')
 return send({action:'reserve',id:crypto.randomUUID(),invoice:data.value.invoice.id,line:lineId.value,kind:kind.value,qty:kind.value==='return'?qty.value:0,cents:cents.value,restock:restock.value,reason:reason.value},
  (kind.value==='return'?'Return '+qty.value+' × ':'Reduce price for ')+line.value.description+' — '+sources+'. '+(restock.value?'Restock after confirmation. ':'Stock unchanged. ')+'Invoice balances update automatically. Confirm manual refunds only after payment.')
}
function confirmManual(c:any,p:any){
 return send({action:'confirm',id:c.id,part:p.id,reference:refs.value[p.id],completed:true},'Confirm you already returned '+money(p.cents)+' via the original '+p.method+' payment. This only records the refund.')
}
function retry(c:any){return send({action:'retry',id:c.id},'Check Stripe and retry any outstanding amount against its original payment?')}
async function history(){
 try{const h:any=await adminFetch('/api/admin/accounting/stripe-history?order_id='+data.value.invoice.order_id);stripeRows.value=h.refunds}
 catch{message.value='Stripe history unavailable.'}
}
async function reconcile(id:string){
 busy.value=true
 try{await adminFetch(base+'/reconcile',{method:'POST',body:{refund_id:id}});await refresh();await history()}
 catch{message.value='Reconciliation failed.'}finally{busy.value=false}
}
onMounted(async()=>{
 if(search.value)return lookup()
 busy.value=true
 try{notes.value=await adminFetch('/api/admin/accounting/credit-notes')}catch{message.value='Unable to load credit notes.'}finally{busy.value=false}
})
</script>
<style scoped>
section{@apply space-y-3 rounded-xl border bg-white p-5}
h2{@apply text-lg font-bold}
label{@apply block text-sm font-semibold}
input:not([type=radio]):not([type=checkbox]),select{@apply mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2.5}
button{@apply rounded-lg bg-blue-700 px-4 py-2.5 font-bold text-white hover:bg-blue-800 disabled:opacity-50}
</style>