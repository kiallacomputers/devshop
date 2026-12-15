<template>
 <div class="my-3 rounded-xl border p-4 text-sm print:hidden" :class="colour" role="status" aria-live="polite">
  <div class="flex flex-wrap items-center justify-between gap-2">
   <strong>Stripe refund · {{amount}} <span v-if="number">· {{number}}</span></strong>
   <span class="inline-flex items-center gap-2 font-bold">
    <span v-if="working" class="inline-block h-4 w-4 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin" aria-hidden="true"></span>
    {{label}}
   </span>
  </div>
  <ol class="mt-3 space-y-1">
   <li>Refund requested · {{stamp(requested)}}</li>
   <li v-if="part.confirmation">Stripe confirmed · {{stamp(part.confirmed_at)}}</li>
   <li v-else-if="part.stripe_updated_at">Last update · {{stamp(part.stripe_updated_at)}}</li>
   <li v-if="posted">Credit posted · {{stamp(posted)}}</li>
   <li v-else-if="part.confirmation">Waiting for the remaining payments to be confirmed.</li>
  </ol>
  <p v-if="reference" class="mt-2 break-all text-xs">Stripe reference <span class="select-all font-mono">{{reference}}</span></p>
  <p v-if="review" class="mt-2 font-semibold">Check the original payment in Stripe before taking further action.</p>
 </div>
</template>
<script setup lang="ts">
const props=defineProps<{part:any,requested:string,posted?:string|null,number?:string}>()
const amount=computed(()=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(props.part.cents/100))
const reference=computed(()=>props.part.confirmation||props.part.stripe_reference)
const labels:Record<string,string>={submitting:'Sending to Stripe',pending:'Pending with Stripe',succeeded:'Stripe succeeded · checking records',failed:'Refund failed',canceled:'Refund cancelled',requires_action:'Action required',unknown:'Confirmation unavailable'}
const state=computed(()=>props.part.stripe_state||'')
const label=computed(()=>props.part.confirmation?'Refund confirmed':labels[state.value]||'Awaiting Stripe confirmation')
const review=computed(()=>!props.part.confirmation && ['failed','canceled','requires_action','unknown'].includes(state.value))
const working=computed(()=>!props.part.confirmation&&!review.value)
const colour=computed(()=>review.value?'border-amber-300 bg-amber-50 text-amber-950':working.value?'border-blue-200 bg-blue-50 text-blue-950':'border-emerald-200 bg-emerald-50 text-emerald-950')
function stamp(v:string){return new Date(v).toLocaleString('en-AU',{timeZone:'Australia/Sydney',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'}).replaceAll('/','-')}
</script>
