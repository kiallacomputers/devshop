<template>
<main class="admin-content mx-auto max-w-5xl space-y-5">
 <NuxtLink to="/admin/accounting/invoices" class="font-bold text-blue-700">← Sales &amp; Invoices</NuxtLink>
 <h1 class="text-3xl font-black">{{search?'Apply Credit':'Credit Notes'}}</h1>
 <p class="text-slate-600">Sandbox only · Credits reduce the outstanding balance first. Any refund goes to the original payment source.</p>
 <section v-if="!search">
  <div class="flex flex-wrap gap-2">
   <button type="button" v-for="opt in filters" :key="opt" :aria-pressed="filter===opt" :class="filter===opt?'ring-2 ring-blue-400 ring-offset-2':'opacity-75'" @click="filter=opt">{{opt}} ({{notes.filter(n=>fits(n,opt)).length}})</button>
  </div>
  <p class="text-sm text-slate-600">Open an outstanding credit to check Stripe, retry the same request or confirm a manual refund. No customer emails leave DevKC.</p>
  <label>Search credit notes<input v-model.trim="term" placeholder="Credit number, invoice or customer"></label>
  <p v-if="busy">Loading…</p>
  <p v-else-if="!matches.length && !message">No matching credits. Open an invoice to apply a credit.</p>
  <NuxtLink v-for="c in matches" :key="c.number" :to="c.url" class="flex flex-wrap justify-between gap-2 border-b py-4">
   <span><strong class="text-blue-700">{{c.number}} · {{c.invoice_number}}</strong><br>{{c.customer_name}} · {{formatSalesDate(c.date)}}</span>
   <span class="text-right">{{c.kind}} · {{money(c.amount*100)}}<br><strong class="text-blue-700">{{c.closed?'Closed · released':c.posted?(c.email==='failed'?'PDF email failed':c.email==='queued'?'PDF queued':'View / print'):c.state}}</strong></span>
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
    <h2>Select products or services</h2>
    <article v-for="r in rows" :key="r.line_id" class="rounded-xl border p-4 space-y-3" :class="r.selected?'border-blue-400 bg-blue-50/40':''">
     <label class="flex items-start gap-3"><input type="checkbox" v-model="r.selected">
      <span class="flex-1">{{r.description}}<small class="block text-slate-600">{{r.units}} of {{r.quantity}} retained · {{money(r.remaining)}} available</small></span>
      <strong v-if="r.selected">{{money(lineCents(r))}}</strong>
     </label>
     <div v-if="r.selected" class="grid gap-3 sm:grid-cols-2">
      <label>Credit type<select v-model="r.kind"><option value="return">Product return</option><option value="adjustment">Price adjustment</option></select></label>
      <template v-if="r.kind==='return'">
       <label>Quantity returned<input type="number" min="1" :max="r.units" v-model.number="r.qty" required></label>
       <label v-if="r.can_restock"><input type="checkbox" v-model="r.restock"> Return {{r.qty}} to saleable stock</label>
       <small v-else>No eligible stock issue. Stock stays unchanged.</small>
      </template>
      <template v-else>
       <label>Reduction type<select v-model="r.unit" @change="r.amount=''"><option value="aud">Dollar amount</option><option value="pct">Percentage of remaining value</option></select></label>
       <label>{{r.unit==='pct'?'Percentage (%)':'Reduction (AUD)'}}<input type="number" min="0.01" step="0.01" :max="r.unit==='pct'?99.99:(r.remaining-1)/100" v-model.number="r.amount" required></label>
       <small>Customer keeps the product. Stock stays unchanged.</small>
      </template>
      <p>Remaining after credit {{money(r.remaining-lineCents(r))}}</p>
     </div>
    </article>
    <template v-if="rows.length">
     <label>Reason<input v-model.trim="reason" maxlength="300" required placeholder="Reason for this credit"></label>
     <div class="rounded-xl bg-blue-50 p-4">
      <h2>Credit {{money(cents)}} · {{selected.length}} selected</h2>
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
    <b>CN-{{c.number}} · {{money(c.cents)}}</b>
    <p v-for="item in c.credit_items" :key="item.line_id">{{description(item.line_id)}} · {{item.kind==='return'?'Return × '+item.qty:'Price adjustment'}} · {{money(item.cents)}} {{item.restock?'· Restock':''}}</p>
    <p>{{formatSalesDate(c.created_at)}} · {{c.reason}} · {{c.posted_at?'Posted':'Pending'}}</p>
    <div v-for="p in c.product_credit_parts" :key="p.id" class="break-words text-sm">
     <StripeRefundStatus v-if="p.method==='Stripe'" :part="p" :number="'CN-'+c.number" :requested="c.created_at" :posted="c.posted_at"/>
     <span v-else>{{p.method}} · {{money(p.cents)}} · Original {{p.original_ref||p.source}} · {{p.confirmation||'Awaiting confirmation'}}</span>
     <form v-if="!p.confirmation && p.method!=='Stripe' && !needsCard(c)" class="mt-2 flex flex-wrap items-end gap-2" @submit.prevent="confirmManual(c,p)">
      <label>Original-method refund reference<input required maxlength="150" v-model.trim="refs[p.id]" :disabled="busy"></label>
      <button :disabled="busy || !refs[p.id]">Confirm {{p.method}} refund</button>
     </form>
    </div>
    <div v-if="needsCard(c)" class="flex flex-wrap gap-2">
     <button :disabled="busy" @click="send({action:'check',id:c.id},'Check Stripe for an existing refund without creating another?')">Check Stripe status</button>
     <button v-if="canClose(c)" :disabled="busy" @click="send({action:'close',id:c.id},'Verify the unsuccessful refund with Stripe and release the reserved balance? This does not send a refund.')">Close failed request</button>
     <button v-else-if="c.product_credit_parts.some((p:any)=>p.method==='Stripe'&&!p.confirmation&&!p.stripe_reference)" :disabled="busy" @click="retry(c)">Retry same request</button>
    </div>
    <p v-if="c.email_state==='simulated'">PDF email simulated in sandbox outbox</p>
    <button v-if="['failed','queued'].includes(c.email_state)" :disabled="busy" @click="send({action:'email',id:c.id},'Retry the PDF email in the sandbox outbox?')">Retry PDF email</button>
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
const filters=['All','Pending','Needs review','PDF issues','Closed']
const filter=ref('All')
function fits(c:any,opt:string){
 if(opt==='Closed')return c.closed
 if(opt==='Pending')return !c.closed&&!c.posted&&c.state!=='Needs review'
 if(opt==='PDF issues')return ['queued','failed'].includes(c.email)
 return opt==='All'||c.state===opt
}
const matches=computed(()=>notes.value.filter(c=>fits(c,filter.value)&&[c.number,c.invoice_number,c.customer_name,c.kind].join(' ').toLowerCase().includes(term.value.toLowerCase())))
const search=ref(String(route.query.invoice||'')),busy=ref(false),message=ref(''),data=ref<any>(null)
const rows=ref<any[]>([]),reason=ref(''),refs=ref<Record<string,string>>({}),stripeRows=ref<any[]>([])
const base='/api/admin/accounting/refunds'
const money=(c:number)=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(c/100)
const description=(id:number)=>data.value.lines.find((l:any)=>l.line_id===id)?.description
const pending=computed(()=>data.value.credits.some((c:any)=>!c.posted_at))
const needsCard=(c:any)=>c.product_credit_parts.some((p:any)=>p.method==='Stripe'&&!p.confirmation)
const canClose=(c:any)=>c.product_credit_parts.every((p:any)=>p.method==='Invoice balance'||(!p.confirmation&&(p.method!=='Stripe'||['failed','canceled'].includes(p.stripe_state))))
const used=computed(()=>data.value.credits.reduce((n:number,c:any)=>n+c.cents,0)+data.value.legacy.reduce((n:number,r:any)=>n+Math.round(r.amount*100),0))
const available=computed(()=>Math.max(0,Math.round(data.value.invoice.total*100)-used.value+data.value.credits.filter((c:any)=>c.posted_at).reduce((n:number,c:any)=>n+c.product_credit_parts.filter((p:any)=>p.method==="Invoice balance").reduce((a:number,p:any)=>a+p.cents,0),0)))
const selected=computed(()=>rows.value.filter(r=>r.selected))
function lineCents(r:any){
 return r.kind==='return'?Math.round(r.remaining*r.qty/r.units):
  r.unit==='pct'?Math.round(r.remaining*Math.round(Number(r.amount)*100)/10000):Math.round(Number(r.amount)*100)
}
const cents=computed(()=>selected.value.reduce((n,r)=>n+lineCents(r),0))
const valid=computed(()=>cents.value>0&&cents.value<=available.value&&selected.value.every(r=>lineCents(r)>0&&
 (r.kind==='return'?Number.isInteger(r.qty)&&r.qty>0&&r.qty<=r.units:lineCents(r)<r.remaining)))
const allocation=computed(()=>{
 let left=cents.value
 return data.value.sources.map((s:any)=>{const amount=Math.min(left,s.available);left-=amount;return {...s,amount}}).filter((p:any)=>p.amount>0)
})
function reset(){reason.value='';rows.value=[]}
function setLines(d:any){
 rows.value=d.lines.filter((l:any)=>l.remaining>0&&l.units>0).map((l:any)=>({...l,selected:false,kind:'return',qty:1,unit:'aud',amount:'',restock:false}))
}
async function refresh(){
 data.value=null;stripeRows.value=[];reset()
 const d:any=await adminFetch(base+'?sale='+encodeURIComponent(search.value))
 setLines(d)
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
    message.value=next.credits.length<before.credits.length?'Request closed.':next.credits.some((c:any)=>!c.posted_at)?'Stripe confirmed. Check the remaining payment methods.':'Stripe refund confirmed and credit posted.'
    reset();setLines(next)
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
  if(result.email==='failed')message.value='Credit posted. PDF email failed. Check the invoice email address and retry.'
  await refresh()
 }catch(e:any){
  message.value=(e.data?.statusMessage||'Outcome uncertain.')+' Check history before retrying.'
  try{await refresh()}catch{data.value=null}
 }finally{processing.value='';busy.value=false}
}
function submit(){
 if(!valid.value||!reason.value)return
 const sources=allocation.value.map((a:any)=>money(a.amount)+' via '+a.method).join(', ')
 const items=selected.value.map(r=>({line_id:r.line_id,qty:r.kind==='return'?r.qty:0,kind:r.kind,cents:lineCents(r),restock:r.kind==='return'&&r.restock}))
 const summary=selected.value.map((r,n)=>r.description+' · '+(r.kind==='return'?'Return × '+r.qty:'Adjustment')+' · '+money(items[n].cents)+(items[n].restock?' · Restock':'')).join(' | ')
 return send({action:'reserve',id:crypto.randomUUID(),invoice:data.value.invoice.id,items,reason:reason.value},
  summary+'\nTotal '+money(cents.value)+' — '+sources+'. '+(allocation.value.some((a:any)=>a.method==='Stripe')?'Stripe refunds automatically. ':'')+(allocation.value.some((a:any)=>!['Stripe','Invoice balance'].includes(a.method))?'Confirm manual refunds after payment. ':'')+'The PDF goes to the sandbox outbox.')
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