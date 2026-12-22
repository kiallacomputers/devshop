<template>
 <main class="min-h-screen bg-slate-50"><div class="mx-auto max-w-7xl px-4 py-8">
 <NuxtLink to="/admin" class="text-sm font-semibold text-blue-600">← Admin Dashboard</NuxtLink>
 <h1 class="mt-3 text-3xl font-bold text-slate-900">Pricing Levels</h1>
 <p class="mt-2 text-slate-600">Accounting controls the Standard price. Discounts are calculated from verified supplier RRP and limited by profit, landed cost and the Standard price. Staff follows Family.</p>
 <p v-if="message" role="status" class="my-4 border bg-white p-3">{{message}}</p>
 <section class="mt-6 overflow-x-auto border bg-white p-4">
 <table class="w-full min-w-[950px] text-sm"><thead class="text-left text-slate-600"><tr><th>Level</th><th>RRP discount %</th><th>Min. margin %</th><th>Min. profit $</th><th>Fee %</th><th>Fee $ / item</th><th>Active</th><th>Customers</th><th></th></tr></thead>
 <tbody><tr v-for="l in levels" :key="l.key" class="border-t"><td class="py-3 font-semibold">{{l.name}}</td><template v-if="l.key==='standard'||l.key==='staff'"><td colspan="5" class="text-slate-500">{{l.key==='standard'?'Accounting Standard price':'Same discount and protection as Family'}}</td></template>
 <template v-else><td v-for="k in fields" :key="k" class="p-1"><input v-model.number="l[k]" type="number" min="0" step="0.01" class="w-24 border p-2" :aria-label="k"/></td></template><td><input v-model="l.active" type="checkbox" :disabled="l.key==='standard'||l.key==='staff'"/></td><td>{{l.assigned_customers}}</td><td><button v-if="!['standard','staff'].includes(l.key)" class="admin-btn-primary" :disabled="busy" @click="save(l)">Save</button></td></tr></tbody></table>
 <div class="mt-4 flex gap-2"><input v-model="newName" placeholder="New pricing level" class="border p-2"/><button class="admin-btn-secondary" :disabled="busy||!newName.trim()" @click="createLevel">Add level</button></div>
 </section>
 <section class="mt-6 border bg-white p-5"><h2 class="text-xl font-bold">Product pricing preview</h2><p class="text-sm text-slate-500">Review saved pricing rules before offering discounts. A category or product cap can only reduce the discount.</p>
 <div class="mt-4 flex flex-wrap gap-2"><input v-model="sku" class="border p-2" placeholder="Exact product code" @keyup.enter="loadRules"/><select v-model="previewKey" class="border p-2" @change="loadRules"><option v-for="l in levels" :key="l.key" :value="l.key">{{l.name}}</option></select><button class="admin-btn-primary" @click="loadRules">Preview</button></div>
 <div v-for="p in products" :key="p.id" class="mt-4 border p-4"><h3 class="font-semibold">{{p.name}} ({{p.product_code}})</h3><div class="my-3 grid grid-cols-2 gap-2 lg:grid-cols-6"><div v-for="(label,k) in previewFields" :key="k"><div class="text-xs text-slate-500">{{label}}</div><b>{{money(p.preview?.[k])}}</b></div></div><p class="mb-3 text-sm" :class="p.preview?.reason==='below_floor'?'text-red-700':'text-slate-600'">{{reasons[p.preview?.reason]||p.preview?.reason}}</p>
 <div class="flex flex-wrap items-center gap-3"><label>Max discount % <input v-model.number="p.rule.max_discount_percent" type="number" min="0" max="100" class="w-24 border p-2" placeholder="No cap"/></label><label><input v-model="p.rule.excluded" type="checkbox"/> Exclude discounts</label><button class="admin-btn-secondary" @click="saveRule('product',p.id,p.rule)">Save product rule</button></div></div>
 </section>
 <section class="mt-6 border bg-white p-5"><h2 class="text-xl font-bold">Category discount limits</h2><div class="mt-4 flex flex-wrap items-center gap-3"><select v-model="categoryId" class="max-w-xs border p-2"><option :value="null">Choose category</option><option v-for="c in categories" :key="c.id" :value="c.id">{{c.name}}</option></select><template v-if="category"><label>Max discount % <input v-model.number="category.rule.max_discount_percent" type="number" min="0" max="100" class="w-24 border p-2"/></label><label><input v-model="category.rule.excluded" type="checkbox"/> Exclude discounts</label><button class="admin-btn-secondary" @click="saveRule('category',category.id,category.rule)">Save category rule</button></template></div></section>
 </div></main>
</template>
<script setup lang="ts">
definePageMeta({layout:"admin",middleware:["admin","superadmin"]});
const {adminFetch}=useAdminFetch();
const levels=ref<any[]>([]),products=ref<any[]>([]),categories=ref<any[]>([]),categoryId=ref<number|null>(null),previewKey=ref("family"),sku=ref(""),newName=ref(""),busy=ref(false),message=ref("");
const fields=["discount_percent","min_margin_percent","min_profit","fee_percent","fee_fixed"];
const previewFields={standardPrice:"Standard",rrp:"Supplier RRP",cost:"Cost ex GST",minimumPrice:"Minimum",price:"Customer price",profit:"Profit ex GST"};
const reasons:Record<string,string>={below_floor:"Review: Standard is already below the margin floor. No discount applied.",missing_data:"Verified cost or RRP missing. No discount applied.",excluded:"Discount excluded.",discounted:"Discount applied with profit protection.",standard:"Standard price retained."};
const money=(v:any)=>v==null?"—":new Intl.NumberFormat("en-AU",{style:"currency",currency:"AUD"}).format(Number(v));
const category=computed(()=>categories.value.find(c=>c.id===categoryId.value));
const rule=(v:any)=>({max_discount_percent:(Array.isArray(v)?v[0]:v)?.max_discount_percent??null,excluded:(Array.isArray(v)?v[0]:v)?.excluded===true});
const error=(e:any)=>{message.value=e?.data?.statusMessage||e.message||"Request failed"};
async function load(){try{levels.value=await adminFetch<any[]>("/api/admin/pricing-levels")}catch(e){error(e)}}
async function loadRules(){try{const r:any=await adminFetch("/api/admin/pricing-levels/rules",{query:{sku:sku.value,key:previewKey.value}});products.value=(r.products||[]).map((p:any)=>({...p,rule:rule(p.kc_discount_product_rules)}));categories.value=(r.categories||[]).map((c:any)=>({...c,rule:rule(c.kc_discount_category_rules)}));if(sku.value&&!products.value.length)message.value="No matching product code."}catch(e){error(e)}}
async function save(l:any){busy.value=true;try{await adminFetch("/api/admin/pricing-levels/"+encodeURIComponent(l.key),{method:"PUT",body:l});message.value=l.name+" saved.";await load();await loadRules()}catch(e){error(e)}finally{busy.value=false}}
async function createLevel(){busy.value=true;try{await adminFetch("/api/admin/pricing-levels",{method:"POST",body:{name:newName.value,sort_order:levels.value.length*10,active:true}});newName.value="";message.value="Pricing level added.";await load()}catch(e){error(e)}finally{busy.value=false}}
async function saveRule(kind:string,id:number,r:any){try{await adminFetch("/api/admin/pricing-levels/rules",{method:"PUT",body:{kind,id,cap:r.max_discount_percent,excluded:r.excluded}});message.value="Discount rule saved.";await loadRules()}catch(e){error(e)}}
onMounted(async()=>{await load();await loadRules()});
</script>