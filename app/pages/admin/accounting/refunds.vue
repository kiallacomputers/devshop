<template>
<main class="admin-content space-y-5">
<NuxtLink to="/admin/accounting" class="font-bold text-blue-700">Back to Accounting</NuxtLink>
<h1 class="text-3xl font-black">Stripe Refunds</h1><p class="text-sm text-slate-600">Sandbox only · SuperAdmin · Refunds do not restock products.</p>
<form class="flex flex-wrap items-end gap-3" @submit.prevent="lookup"><label>Order number<input v-model="order" type="number" min="1" required class="block rounded border p-2" :disabled="busy"/></label><button class="primary" :disabled="busy||!!request">Find order</button></form>
<p v-if="error" role="alert" class="rounded bg-red-50 p-3 text-red-800">{{error}}</p><p v-if="notice" role="status" class="rounded bg-amber-50 p-3">{{notice}}</p>
<section v-if="details" class="rounded-xl border bg-white p-5 space-y-4">
<h2 class="text-xl font-bold">Order #{{details.order_id}} · {{details.invoice_number}}</h2>
<p>Original payment: {{money(details.paid_cents)}} · Available: {{money(details.available_cents)}}</p>
<form v-if="details.available_cents>0&&!request" class="space-y-3" @submit.prevent="prepare">
<label class="block"><input v-model="mode" type="radio" value="full"/> Full remaining refund</label><label class="block"><input v-model="mode" type="radio" value="partial"/> Partial refund</label>
<label v-if="mode==='partial'">Amount (AUD)<input v-model="amount" type="number" min="0.01" :max="details.available_cents/100" step="0.01" required class="block rounded border p-2"/></label>
<button class="primary" :disabled="busy">Review refund</button></form>
<div v-if="request" class="rounded border border-amber-500 p-4 space-y-3"><p class="font-bold">Confirm refund of {{money(request.amount_cents)}} for order #{{request.order_id}}</p><p>This issues a Stripe test refund. Do not start another request if the result is uncertain.</p><button class="primary" :disabled="busy" @click="submit">{{busy?'Processing…':uncertain?'Retry same request':'Confirm refund'}}</button><button v-if="!uncertain" class="ml-3 underline" :disabled="busy" @click="request=null">Cancel</button></div>
<h2 class="font-bold">Persistent requests</h2><div v-for="r in records.requests" :key="r.request_id" class="border-t py-2 text-sm">{{r.request_id}} · {{money(r.amount_cents)}} · {{r.status}}<button v-if="!r.stripe_refund_id" class="ml-2 underline" :disabled="busy||!!request" @click="resume(r)">Resume original request</button></div>
<h2 class="font-bold">Accounting credit notes</h2><div v-for="r in records.credits" :key="r.id"><NuxtLink :to="'/admin/accounting/credit-note?id='+r.id" class="underline">Draft credit note #{{r.id}} · {{money(Number(r.amount)*100)}}</NuxtLink></div>
<h2 class="font-bold">Stripe refund history</h2><div class="overflow-x-auto"><table class="w-full text-left text-sm"><thead><tr><th>Refund</th><th>Amount</th><th>Stripe status</th><th>Accounting</th></tr></thead><tbody><tr v-for="r in details.refunds" :key="r.id" class="border-t"><td class="py-2">{{r.id}}</td><td>{{money(r.amount_cents)}}</td><td>{{r.status}}</td><td>{{r.posted?'Posted':'Not posted'}} <button v-if="!r.posted&&r.status==='succeeded'" class="underline" :disabled="busy||!!request" @click="reconcile(r.id)">Reconcile</button></td></tr></tbody></table></div><p v-if="!details.refunds.length">No refunds recorded in Stripe.</p>
</section>
</main>
</template>
<script setup lang="ts">
definePageMeta({layout:"admin",middleware:["admin","superadmin"]});
const {adminFetch}=useAdminFetch();
const order=ref(""),mode=ref("full"),amount=ref(""),details=ref<any>(null),request=ref<any>(null),busy=ref(false),uncertain=ref(false),error=ref(""),notice=ref("");
const records=ref<any>({requests:[],credits:[]});
function resume(r:any){request.value={order_id:r.order_id,amount_cents:r.amount_cents,request_id:r.request_id};uncertain.value=true;}
async function reconcile(id:string){busy.value=true;try{await adminFetch("/api/admin/accounting/refunds/reconcile",{method:"POST",body:{refund_id:id}});notice.value="Reconciliation completed";}catch{error.value="Reconciliation failed";}finally{busy.value=false;}await lookup();}
const money=(c:number)=>new Intl.NumberFormat("en-AU",{style:"currency",currency:"AUD"}).format(c/100);
async function lookup(){if(busy.value||request.value)return;busy.value=true;error.value="";details.value=null;try{details.value=await adminFetch("/api/admin/accounting/refunds?order_id="+encodeURIComponent(order.value));records.value=await adminFetch("/api/admin/accounting/refunds/records?order_id="+encodeURIComponent(order.value));}catch{error.value="Unable to verify paid order and Stripe balance.";}finally{busy.value=false;}}
function prepare(){const c=mode.value==="full"?details.value.available_cents:Math.round(Number(amount.value)*100);if(!Number.isSafeInteger(c)||c<=0||c>details.value.available_cents)return;request.value={order_id:details.value.order_id,amount_cents:c,request_id:crypto.randomUUID()};uncertain.value=false;error.value="";}
async function submit(){if(busy.value||!request.value)return;busy.value=true;error.value="";try{const r:any=await adminFetch("/api/admin/accounting/refunds",{method:"POST",body:request.value});notice.value="Stripe refund "+r.refund_id+": "+r.status+"; accounting: "+r.accounting;request.value=null;uncertain.value=false;busy.value=false;await lookup();}catch{uncertain.value=true;error.value="Refund outcome uncertain. Retry only this same request; do not create another refund. Check Stripe before leaving this page.";}finally{busy.value=false;}}
</script>
