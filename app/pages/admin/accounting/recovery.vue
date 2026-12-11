<template>
 <main class="admin-content">
  <div class="mb-5 flex flex-wrap items-center justify-between gap-3"><div><p class="text-xs font-bold uppercase text-blue-600">SuperAdmin · Accounting</p><h1 class="text-3xl font-black">Recovery History</h1><p class="text-sm text-slate-500">Retry accounting only. No customer payment is collected.</p></div><button class="rounded-lg border px-4 py-2 font-bold" :disabled="loading || busy !== null" @click="load">Refresh</button></div>
  <NuxtLink to="/admin/accounting" class="text-sm font-bold text-blue-700">Back to Accounting</NuxtLink>
  <p v-if="error" role="alert" class="my-3 rounded-lg bg-red-50 p-3 text-red-700">{{error}}</p>
  <p v-if="notice" role="status" class="my-3 rounded-lg bg-emerald-50 p-3 text-emerald-800">{{notice}}</p>
  <p v-if="loading" class="p-4">Loading recovery records…</p>
  <template v-else-if="loaded">
   <div class="my-5 grid gap-3 sm:grid-cols-3"><div class="rounded-xl border bg-white p-4">Outstanding <b class="block text-2xl">{{pending.length === 500 ? '500+' : pending.length}}</b></div><div class="rounded-xl border bg-white p-4">Exhausted in queue <b class="block text-2xl">{{pending.filter(o=>attempt(o.id)?.attempts>=3).length}}</b></div><div class="rounded-xl border bg-white p-4">Posted in recent history <b class="block text-2xl">{{invoices.length}}</b></div></div>
   <section class="rounded-xl border bg-white p-4"><h2 class="text-xl font-black">Outstanding paid orders</h2><p class="text-xs text-slate-500">Oldest 500 outstanding orders. Attempt details are from the latest 500 history entries.</p><div class="overflow-x-auto"><table class="mt-3 w-full text-left text-sm"><thead><tr class="border-b"><th class="p-2">Order</th><th>Amount</th><th>Attempts</th><th>Last attempt</th><th>Status</th><th>Action</th></tr></thead><tbody><tr v-for="o in pending" :key="o.id" class="border-b"><td class="p-2">#{{o.id}}</td><td>{{money(o.total)}}</td><td>{{attempt(o.id)?.attempts ?? '—'}}</td><td>{{date(attempt(o.id)?.last_attempt_at)}}</td><td>{{attempt(o.id)?.attempts>=3?'Manual review required':attempt(o.id)?'Retry pending':'Awaiting recovery'}}</td><td><button class="rounded-lg border px-3 py-2 font-bold" :disabled="busy!==null" @click="retry(o.id)">{{busy===o.id?'Posting…':'Retry posting'}}</button></td></tr></tbody></table></div><p v-if="!pending.length" class="mt-3 text-emerald-700">No outstanding paid orders.</p></section>
   <section class="mt-5 rounded-xl border bg-white p-4"><h2 class="text-xl font-black">Recent automatic recovery records</h2><p class="text-xs text-slate-500">Latest 500 order-level summaries, not an individual attempt log.</p><div class="overflow-x-auto"><table class="mt-3 w-full text-left text-sm"><thead><tr class="border-b"><th class="p-2">Order</th><th>Attempts</th><th>Last attempt</th><th>Error code</th><th>Invoice / status</th></tr></thead><tbody><tr v-for="h in history" :key="h.order_id" class="border-b"><td class="p-2">#{{h.order_id}}</td><td>{{h.attempts}}</td><td>{{date(h.last_attempt_at)}}</td><td>{{h.last_error_code || '—'}}</td><td>{{invoice(h.order_id)?.invoice_number || (h.attempts>=3?'Limit reached':'Not posted')}}</td></tr></tbody></table></div><p v-if="!history.length" class="mt-3 text-slate-500">No automatic recovery attempts recorded.</p></section>
  </template>
 </main>
</template>
<script setup lang="ts">
definePageMeta({layout:"admin",middleware:["admin","superadmin"]});
const {adminFetch}=useAdminFetch();
const pending=ref<any[]>([]),history=ref<any[]>([]),invoices=ref<any[]>([]);
const loading=ref(false),loaded=ref(false),error=ref(""),notice=ref(""),busy=ref<number|null>(null);
const attempt=(id:number)=>history.value.find(x=>x.order_id===id);
const invoice=(id:number)=>invoices.value.find(x=>x.order_id===id);
const date=(v:any)=>v?new Date(v).toLocaleString("en-AU"):"—";
const money=(v:any)=>new Intl.NumberFormat("en-AU",{style:"currency",currency:"AUD"}).format(Number(v));
async function load(){loading.value=true;loaded.value=false;error.value="";try{const r:any=await adminFetch("/api/admin/accounting/recovery");pending.value=r.pending;history.value=r.history;invoices.value=r.invoices;loaded.value=true;}catch{error.value="Unable to load recovery records.";}finally{loading.value=false;}}
async function retry(id:number){if(busy.value!==null||!window.confirm("Retry accounting posting for order #"+id+"? No payment will be collected."))return;busy.value=id;error.value="";notice.value="";try{await adminFetch("/api/admin/accounting/post-order",{method:"POST",body:{order_id:id}});notice.value="Accounting posting completed for order #"+id;await load();}catch{error.value="Posting failed. Review the order before retrying.";}finally{busy.value=null;}}
onMounted(load);
</script>
