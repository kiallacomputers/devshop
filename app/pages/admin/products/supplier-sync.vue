<script setup lang="ts">
definePageMeta({layout:'admin',middleware:'admin'})
const {adminFetch}=useAdminFetch()
const busy=ref(false),problem=ref(''),rows=ref<any[]>([])
async function refresh(){
  busy.value=true
  problem.value=''
  try{
    const result=await adminFetch('/api/admin/products/supplier-sync',{method:'POST',body:{action:'history'}})
    rows.value=result.runs
  }catch(e:any){
    problem.value=e?.statusCode===403?'SuperAdmin access required.':'Could not load sync history.'
  }finally{busy.value=false}
}
const date=(value:string)=>new Date(value).toLocaleString('en-AU',{timeZone:'Australia/Sydney',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).replaceAll('/','-')
onMounted(refresh)
</script>
<template>
 <main class="mx-auto max-w-6xl space-y-5 p-5 text-slate-900">
  <NuxtLink to="/admin/products" class="text-sm font-semibold text-blue-700">← Products</NuxtLink>
  <section class="rounded-lg border bg-white p-5">
   <div class="flex flex-wrap items-center justify-between gap-4">
    <h1 class="text-xl font-bold">KC Accounting sync</h1>
    <button class="rounded border px-4 py-2 font-semibold" :disabled="busy" @click="refresh">Refresh history</button>
   </div>
   <p class="mt-3">DevKC pulls published products daily at 6 am Sydney daylight time or 5 am standard time.</p>
   <p class="mt-2 text-sm text-slate-600">Manage products and Leader imports in Accounting. Missing or inactive items stay in the shop. Stock conflicts retain the shop quantity for review.</p>
   <p v-if="problem" class="mt-3 text-red-700" role="alert">{{problem}}</p>
  </section>
  <section class="overflow-x-auto rounded-lg border bg-white p-5">
   <h2 class="mb-3 font-bold">Daily history</h2>
   <table class="w-full text-left text-sm">
    <thead><tr><th>Sydney time</th><th>Result</th><th>New</th><th>Updated</th><th>Skipped</th><th>Stock conflicts</th></tr></thead>
    <tbody><tr v-for="r in rows" :key="r.id" class="border-t">
     <td>{{date(r.started)}}</td><td>{{r.issue||r.status}}</td><td>{{r.inserted}}</td><td>{{r.updated}}</td><td>{{r.skipped}}</td><td>{{r.conflicts}}</td>
    </tr></tbody>
   </table>
   <p v-if="!rows.length&&!problem">{{busy?'Loading…':'No runs yet.'}}</p>
  </section>
 </main>
</template>
<style scoped>td,th{padding:.8rem;min-width:6rem}</style>
