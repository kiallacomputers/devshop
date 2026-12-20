<template>
  <main class="mx-auto max-w-6xl space-y-5 p-5 text-slate-900">
    <NuxtLink to="/admin/products" class="text-sm font-semibold text-blue-700">← Products</NuxtLink>
    <section class="rounded-lg border bg-white p-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="text-xs font-bold uppercase tracking-wider text-slate-500">Leader Systems</p>
          <h1 class="text-2xl font-bold">Supplier Sync</h1>
        </div>
        <div class="flex flex-wrap gap-2">
          <button class="outlineBtn" :disabled="busy" @click="load">Refresh</button>
          <button class="outlineBtn" :disabled="busy" @click="run('test')">Test Connection</button>
          <button class="primaryBtn" :disabled="busy || !state.configured" @click="run('sync')">Sync stock</button>
        </div>
      </div>
      <p class="mt-3 text-sm">Sync updates Leader warehouse quantities only. Local stock is unchanged. Review cost and selling price changes below.</p>
      <p v-if="state.configured===false" class="mt-4 rounded bg-amber-50 p-3 text-sm">
        In the <a class="underline" href="https://partner.leadersystems.com.au/datafeeddownload.html" target="_blank" rel="noopener noreferrer">Leader Data Feed Centre</a>,
        choose CSV with Heading and Long Description – No Compression. Save its private link as LEADER_FEED_URL in Netlify Functions and redeploy.
      </p>
      <p class="mt-3 text-sm text-slate-600">Daily sync {{ state.scheduled ? 'enabled · 19:00 UTC' : 'off' }} · Last successful sync {{ date(state.latest?.started) }}</p>
      <p v-if="busy || message" role="status" class="mt-3 rounded p-3 text-sm" :class="problem ? 'bg-red-50 text-red-800':'bg-blue-50 text-blue-900'">{{ busy ? 'Working…' : message }}</p>
    </section>
    <section v-if="state.latest" class="rounded-lg border bg-white p-5">
      <h2 class="text-lg font-bold">Price review · {{ pending.length }}</h2>
      <p class="mb-3 text-sm text-slate-600">Buy prices exclude GST. Selling prices include GST and use your standard markup plus product adjustments. Skipping applies to this run only.</p>
      <details v-if="state.latest.missing.length" class="mb-4 text-sm text-amber-800">
        <summary class="cursor-pointer">{{ state.latest.missing.length }} missing or ambiguous SKUs left unchanged</summary>
        <p class="break-words">{{ state.latest.missing.join(', ') }}</p>
      </details>
      <template v-if="pending.length">
        <input v-model="query" class="w-full rounded border px-3 py-2" placeholder="Search by product or SKU" aria-label="Filter changes">
        <div class="max-h-96 overflow-auto">
          <table class="w-full text-left text-sm">
            <thead class="sticky top-0 bg-slate-100"><tr><th>Review</th><th>Product</th><th>Buy ex GST</th><th>Sell inc GST</th></tr></thead>
            <tbody><tr v-for="p in filtered" :key="p.sku" class="border-b">
              <td><input v-model="selected" type="checkbox" :value="p.sku" :aria-label="'Review '+p.sku" :disabled="busy || confirming || (selected.length>=100 && !selected.includes(p.sku))"></td>
              <td>{{ p.title }}<div class="text-xs font-semibold text-slate-500">{{ p.sku }}</div></td>
              <td class="whitespace-nowrap">{{ money(p.cost) }} → <b>{{ money(p.newCost) }}</b></td>
              <td class="whitespace-nowrap">{{ money(p.sell) }} → <b>{{ money(p.newSell) }}</b></td>
            </tr></tbody>
          </table>
        </div>
        <div class="mt-4 flex flex-wrap items-center gap-3">
          <span>{{ selected.length }} selected · max 100</span>
          <button v-if="!confirming" class="outlineBtn" :disabled="busy || !selected.length" @click="run('skip')">Skip selected</button>
          <button v-if="!confirming" class="primaryBtn" :disabled="busy || !selected.length" @click="confirming=true">Approve selected</button>
          <template v-else>
            <button class="primaryBtn" :disabled="busy" @click="run('approve')">Confirm {{ selected.length }} price updates</button>
            <button class="outlineBtn" :disabled="busy" @click="confirming=false">Cancel</button>
          </template>
        </div>
      </template>
    </section>
    <section class="rounded-lg border bg-white p-5">
      <h2 class="font-bold">Run history</h2>
      <p v-if="!state.runs.length" class="mt-2 text-sm text-slate-500">No feed runs recorded yet.</p>
      <div v-for="r in state.runs" :key="r.id" class="flex flex-wrap justify-between gap-2 border-b py-3 text-sm">
        <span>{{ date(r.started) }} · {{ r.source }}</span>
        <span :class="r.issue?'text-red-700':'text-green-800'">{{ r.issue || r.matched+' matched' }}</span>
      </div>
    </section>
  </main>
</template>
<script setup lang="ts">
definePageMeta({layout:'admin',middleware:'admin'})
const {adminFetch}=useAdminFetch()
const state=ref<any>({runs:[]}),busy=ref(false),message=ref(''),problem=ref(false)
const selected=ref<string[]>([]),confirming=ref(false),query=ref('')
const pending=computed(()=>(state.value.latest?.changes||[]).filter((p:any)=>!p.decision))
const filtered=computed(()=>pending.value.filter((p:any)=>(p.title+' '+p.sku).toLowerCase().includes(query.value.trim().toLowerCase())))
watch(query,()=>{selected.value=[];confirming.value=false})
const money=(n:number|null)=>n==null?'—':new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(n)
const date=(s:string)=>s?new Date(s).toLocaleString('en-AU',{timeZone:'Australia/Sydney',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).replaceAll('/','-'):'Never'
const call=(action:string)=>adminFetch('/api/admin/products/supplier-sync',{method:'POST',body:{action,run:state.value.latest?.id,skus:selected.value}})
async function run(action:string){
  if(busy.value)return
  busy.value=true
  problem.value=false
  message.value=''
  try{
    if(action!=='history'){
      const result=await call(action)
      problem.value=!!result.issue
      message.value=result.issue || (result.reviewed ? result.reviewed+' decisions saved.' :
        (action==='test'?'Connection verified. Nothing saved. ':'Warehouse stock synced. ')+
        result.matched+' matched, '+result.missing.length+' skipped, '+result.prices+' price changes.')
    }
    if(action!=='test'){
      const history=await call('history')
      if(history.issue){problem.value=true;message.value=history.issue}
      else state.value=history
      selected.value=[]
    }
  }catch(e:any){
    problem.value=true
    message.value=e?.statusCode===403?'SuperAdmin access is required.':'Unable to confirm the request. Refresh the run history before retrying.'
  }finally{busy.value=false;confirming.value=false}
}
const load=()=>run('history')
onMounted(load)
</script>
<style scoped>
button{border-radius:6px;padding:.55rem .85rem;font-weight:600;font-size:.875rem}
button:disabled{opacity:.45;cursor:not-allowed}
.primaryBtn{background:#1d4ed8;color:white}
.outlineBtn{border:1px solid #cbd5e1;background:white}
th,td{padding:.75rem}
</style>
