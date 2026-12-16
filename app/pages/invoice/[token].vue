<template><main class="mx-auto max-w-3xl p-6"><h1 class="text-3xl font-bold">Kialla Computers</h1><p class="my-3 rounded bg-amber-100 p-3 font-bold">SANDBOX — TEST INVOICE. Do not transfer money.</p><p v-if="error">Invoice unavailable.</p><p v-else-if="pending">Loading invoice…</p><section v-else-if="data" class="space-y-4"><h2 class="text-2xl font-bold">Tax Invoice {{data.invoice.invoice_number}}</h2><p>{{data.invoice.customer_name}}</p><p>Issued: {{formatSalesDate(data.invoice.invoice_date)}} · Due: {{formatSalesDate(data.invoice.due_date)}}</p><table class="w-full text-sm"><thead><tr><th class="text-left">Description</th><th>Qty</th><th class="text-right">Total</th></tr></thead><tbody><tr v-for="(line,n) in data.invoice.accounting_invoice_lines" :key="n" class="border-t"><td class="py-3 whitespace-pre-wrap [overflow-wrap:anywhere]">{{line.description}}</td><td class="text-center">{{line.quantity}}</td><td class="text-right">{{money(line.line_total)}}</td></tr></tbody></table><div class="space-y-1 text-right"><p>Subtotal {{money(data.invoice.subtotal)}}</p><p>GST {{money(data.invoice.gst_amount)}}</p><p>Total {{money(data.invoice.total)}}</p><p>Paid {{money(data.invoice.paid_amount)}}</p><h3 class="text-xl font-bold">{{data.balance===0?'Paid in full':'Outstanding '+money(data.balance)}}</h3></div><section v-if="data.eft" class="rounded-xl border p-4"><h3 class="font-bold">EFT bank transfer</h3><p>Bank: {{data.eft.bank_name}}</p><p>Account: {{data.eft.account_name}}</p><p>BSB: {{data.eft.bsb}}</p><p>Account number: {{data.eft.account_number}}</p><p>Reference: {{data.invoice.invoice_number}}</p></section><p v-if="message" role="status">{{message}}</p>
<button v-if="data.stripe" class="rounded-lg bg-blue-700 px-5 py-3 text-white" :disabled="busy" @click="checkout">{{busy?'Opening Checkout…':'Pay '+money(data.balance)+' by card (test)'}}</button><a class="mr-2 rounded border px-4 py-2" :href="'/api/public/invoice/'+encodeURIComponent(String(route.params.token))+'/pdf'">Download PDF</a><button class="rounded border px-4 py-2" @click="printInvoice">Print invoice</button></section></main></template>
<script setup lang="ts">
import { formatSalesDate } from "~~/shared/utils/formatSalesDate";

definePageMeta({layout:false});useHead({meta:[{name:"robots",content:"noindex,nofollow"},{name:"referrer",content:"no-referrer"}]});const route=useRoute();const {data,error,pending,refresh}=await useFetch<any>("/api/public/invoice/"+encodeURIComponent(String(route.params.token)),{server:false});const money=(v:any)=>new Intl.NumberFormat("en-AU",{style:"currency",currency:"AUD"}).format(Number(v||0));function printInvoice(){window.print()}

const busy=ref(false)
const message=ref(route.query.checkout==="cancelled"?"Checkout cancelled. You can try again.":"")
async function checkout(){
  busy.value=true
  try {
    const result=await $fetch<{url:string}>("/api/public/invoice/"+encodeURIComponent(String(route.params.token))+"/checkout",{method:"POST"})
    window.location.assign(result.url)
  }catch(e:any){
    message.value=e.data?.statusMessage||"Unable to open Checkout. Please retry."
    busy.value=false
    await refresh()
  }
}
let recorded=false
function recordView(){
  if(recorded || !data.value?.invoice || error.value || document.visibilityState!=='visible' || route.query.checkout==='returned')return
  recorded=true
  void $fetch('/api/public/invoice-view',{method:'POST',body:{token:String(route.params.token)},retry:0}).catch(()=>{})
}
onMounted(()=>{
  document.addEventListener('visibilitychange',recordView)
  watch(data,recordView,{immediate:true,flush:'post'})
})
onUnmounted(()=>document.removeEventListener('visibilitychange',recordView))
let timer:ReturnType<typeof setTimeout>
onMounted(()=>{
  if(route.query.checkout!=="returned") return
  let remaining=10
  message.value="Checking payment…"
  async function check(){
    await refresh()
    if(data.value?.invoice.status==="paid") message.value="Payment received."
    else if(--remaining) timer=setTimeout(check,2500)
    else message.value="Payment confirmation pending. Refresh shortly."
  }
  timer=setTimeout(check,1500)
})
onUnmounted(()=>clearTimeout(timer))
</script>