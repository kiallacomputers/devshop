<template>
  <main class="mx-auto max-w-7xl px-4 py-8">
    <AdminPageHeader eyebrow="Administration" title="Sandbox Control Centre" description="DevKC environment health and testing readiness." />
    <div class="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 font-semibold text-amber-900">Development only. Never enter real payment details or customer data.</div>
    <button class="mb-4 rounded-lg bg-slate-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-50" :disabled="loading" @click="load">{{ loading ? 'Checking…' : 'Refresh checks' }}</button>
    <p v-if="error" role="alert" class="mb-4 rounded-xl bg-red-50 p-4 text-red-800">{{ error }}</p>
    <template v-if="data">
      <p class="mb-4 text-sm text-slate-500">Last checked: {{ new Date(data.checkedAt).toLocaleString() }}</p>
      <section class="mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <article v-for="check in data.checks" :key="check.label" class="rounded-xl border border-slate-200 bg-white p-5">
          <div class="flex items-center justify-between gap-2"><h2 class="font-bold text-slate-900">{{ check.label }}</h2><span class="rounded-full px-2 py-1 text-xs font-bold uppercase" :class="check.status==='pass'?'bg-emerald-100 text-emerald-800':check.status==='fail'?'bg-red-100 text-red-800':'bg-amber-100 text-amber-800'">{{ check.status }}</span></div>
          <p class="mt-2 text-sm text-slate-600">{{ check.detail }}</p>
        </article>
      </section>
      <section class="mb-6 rounded-xl border border-slate-200 bg-white p-5">
        <h2 class="mb-4 text-lg font-bold">Sandbox database overview</h2>
        <div class="grid gap-4 sm:grid-cols-3"><div v-for="table in data.tables" :key="table.table" class="rounded-lg bg-slate-50 p-4"><p class="text-sm text-slate-600">{{ table.table }}</p><p class="text-2xl font-black">{{ table.ok ? (table.count ?? 'Unknown') : 'Unavailable' }}</p></div></div>
      </section>
    </template>
    <section class="mb-6 rounded-xl border border-slate-200 bg-white p-5">
      <h2 class="text-lg font-bold">Intercepted email activity</h2>
      <p class="text-sm text-slate-600">Latest 100 events within seven days. No external delivery or message content retained.</p>
      <button class="my-3 rounded-lg bg-slate-900 px-4 py-2 text-white" :disabled="outboxBusy" @click="loadOutbox">Refresh outbox</button>
      <p v-if="outboxError" role="alert">{{ outboxError }}</p>
      <div class="overflow-x-auto"><table class="w-full text-left text-sm"><thead><tr><th>Time</th><th>Category</th><th>Recipients</th><th>Attachments</th></tr></thead><tbody><tr v-for="row in outbox" :key="row.id" class="border-t"><td class="py-2">{{ new Date(row.created_at).toLocaleString() }}</td><td>{{ row.category }}</td><td>{{ row.recipient_count }}</td><td>{{ row.attachment_count }}</td></tr></tbody></table></div>
      <p v-if="!outbox.length && !outboxError">No intercepted messages found.</p>
    </section>
    <section class="mb-6 rounded-xl border border-slate-200 bg-white p-5">
      <h2 class="text-lg font-bold">Email simulation</h2>
      <p class="mt-2 text-sm text-slate-600">Preview fictional messages locally. No email is sent, no customer data is loaded, and no message is stored.</p>
      <label class="mt-4 block text-sm font-bold">Message scenario
        <select v-model="scenario" class="mt-1 block w-full rounded-lg border p-2">
          <option value="order">Order confirmation</option>
          <option value="invoice">Invoice notification</option>
          <option value="shipping">Shipping notification</option>
          <option value="reset">Password reset</option>
        </select>
      </label>
      <button class="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-white" @click="previewEmail">Generate simulated message</button>
      <div v-if="preview" class="mt-4 rounded-lg border bg-slate-50 p-4">
        <p class="text-xs font-bold uppercase text-amber-800">Simulation only — not delivered</p>
        <p class="mt-2 text-sm">To: customer@example.invalid</p>
        <p class="font-bold">{{ preview.subject }}</p>
        <p class="mt-3 whitespace-pre-wrap text-sm">{{ preview.body }}</p>
      </div>
    </section>
    <section class="rounded-xl border border-slate-200 bg-white p-5"><h2 class="text-lg font-bold">Planned testing tools</h2><p class="mt-2 text-sm text-slate-600">Test data generation, transaction reset, automated tests and release management are not enabled yet.</p></section>
  </main>
</template>
<script setup lang="ts">
definePageMeta({layout:"admin",middleware:["admin","superadmin"]});
const {adminFetch}=useAdminFetch();
const data=ref<any>(null);
const loading=ref(false);
const error=ref("");
async function load(){
  loading.value=true;error.value="";data.value=null;
  try {data.value=await adminFetch("/api/admin/sandbox");}
  catch {error.value="Unable to load sandbox checks. Verify your SuperAdmin session and database configuration.";}
  finally {loading.value=false;}
}
const scenario=ref("order");
const preview=ref<{subject:string;body:string}|null>(null);
watch(scenario,()=>{preview.value=null;});
function previewEmail(){
  const samples:Record<string,{subject:string;body:string}>={
    order:{subject:"[DEVKC TEST] Order DEMO-1001 confirmed",body:"Hello Test Customer,\nYour fictional order DEMO-1001 has been received.\nTotal: AUD $110.00 (including GST)."},
    invoice:{subject:"[DEVKC TEST] Invoice DEMO-1001",body:"Hello Test Customer,\nYour simulated invoice totals AUD $110.00, including $10.00 GST. No invoice or payment request has been issued."},
    shipping:{subject:"[DEVKC TEST] Order DEMO-1001 dispatched",body:"Hello Test Customer,\nThis is a fictional dispatch notification. No shipment has been created."},
    reset:{subject:"[DEVKC TEST] Password reset",body:"Hello Test Customer,\nThis is a simulated password reset notification. No reset token or active link has been generated."}
  };
  preview.value=samples[scenario.value]||null;
}
const outbox=ref<any[]>([]);
const outboxBusy=ref(false);
const outboxError=ref("");
async function loadOutbox(){
 outboxBusy.value=true;outboxError.value="";
 try{outbox.value=(await adminFetch("/api/admin/sandbox/outbox")).rows;}
 catch{outboxError.value="Unable to load outbox.";}
 finally{outboxBusy.value=false;}
}
onMounted(()=>{load();loadOutbox();});
</script>
