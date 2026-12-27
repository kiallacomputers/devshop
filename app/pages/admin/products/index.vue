<script setup lang="ts">
definePageMeta({layout:'admin',middleware:'admin'})
const {adminFetch}=useAdminFetch()
const rows=ref<any[]>([]), search=ref(''), filter=ref('active'), busy=ref(false), error=ref(''), page=ref(1)
const matches=computed(()=>rows.value.filter(p=>(filter.value==='all'||(filter.value==='featured'?p.active&&p.featured:filter.value==='hidden'?!p.active:p.active))&&[p.product_code,p.name,p.categories?.name].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())))
watch([filter,search],()=>page.value=1)
async function load(){
 busy.value=true;error.value=''
 try{rows.value=await adminFetch('/api/admin/products?view=list');page.value=1}
 catch{error.value='Unable to load the catalogue. Please retry.'}
 finally{busy.value=false}
}
onMounted(load)
</script>
<template>
 <main class="mx-auto max-w-7xl space-y-5 p-5 text-slate-900">
  <header class="flex flex-wrap items-center justify-between gap-3">
   <div><h1 class="text-2xl font-bold">Shop catalogue</h1><p class="mt-1 text-sm text-slate-600">Read only · Manage listings, stock, pricing and freight in Accounting DEV.</p></div>
   <a href="https://kcaccountingdev.netlify.app/items/catalogue" target="_blank" rel="noopener" class="rounded bg-blue-700 px-4 py-2 font-semibold text-white">Open Accounting Items ↗</a>
  </header>
  <div class="flex flex-wrap items-center gap-3">
   <input v-model="search" type="search" class="min-w-0 flex-1 rounded border p-2" aria-label="Search catalogue" placeholder="Search code, name or category">
   <select v-model="filter" aria-label="Publication" class="rounded border p-2"><option value="active">Published</option><option value="featured">Featured</option><option value="hidden">Hidden</option><option value="all">All listings</option></select>
   <button class="rounded border bg-white px-4 py-2" :disabled="busy" @click="load">{{busy?'Loading…':'Refresh'}}</button>
  </div>
  <p v-if="error" role="alert" class="text-red-700">{{error}}</p>
  <div class="overflow-x-auto border bg-white">
   <table class="w-full text-left text-sm"><thead class="bg-slate-800 text-white"><tr><th>Code</th><th>Product</th><th>Category</th><th>Price</th><th>Local</th><th>Visibility</th></tr></thead>
   <tbody><tr v-for="p in matches.slice((page-1)*40,page*40)" :key="p.id" class="border-t">
    <td>{{p.product_code}}</td><td><a v-if="p.active" class="font-semibold text-blue-700" :href="'/product/'+p.slug" target="_blank" rel="noopener">{{p.name}}</a><span v-else>{{p.name}}</span></td>
    <td>{{p.categories?.name}}</td><td>{{Number(p.price).toLocaleString('en-AU',{style:'currency',currency:'AUD'})}}</td><td>{{p.stock}}</td>
    <td class="whitespace-nowrap">{{!p.active?'Hidden':p.featured?'★ Featured':'Published'}}</td>
   </tr></tbody></table>
   <p v-if="!busy&&!matches.length" class="p-5">No matching products.</p>
  </div>
  <footer class="flex items-center gap-4 text-sm"><span>{{matches.length}} listings · Page {{page}}</span><button class="ml-auto disabled:opacity-40" :disabled="page===1" @click="page--">Previous</button><button class="disabled:opacity-40" :disabled="page*40>=matches.length" @click="page++">Next</button></footer>
 </main>
</template>
<style scoped>td,th{padding:12px}</style>