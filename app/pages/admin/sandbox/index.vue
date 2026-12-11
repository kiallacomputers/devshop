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
    <section class="rounded-xl border border-slate-200 bg-white p-5"><h2 class="text-lg font-bold">Planned testing tools</h2><p class="mt-2 text-sm text-slate-600">Test data generation, email outbox, transaction reset, automated tests and release management are not enabled yet.</p></section>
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
onMounted(load);
</script>
