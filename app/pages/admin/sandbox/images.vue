<template>
<main class="mx-auto max-w-7xl p-6">
<AdminPageHeader eyebrow="Sandbox" title="Image Optimisation Centre" description="Read-only product storage audit." />
<NuxtLink to="/admin/sandbox" class="text-blue-700 underline">Sandbox Control Centre</NuxtLink>
<button class="ml-4 rounded-lg bg-blue-700 px-4 py-2 font-bold text-white" :disabled="busy" @click="load">{{busy?'Scanning…':'Refresh audit'}}</button>
<p v-if="error" role="alert" class="my-4 text-red-700">{{error}}</p>
<template v-if="audit">
<div class="my-6 grid gap-4 sm:grid-cols-3">
<div v-for="item in [{label:'Stored objects',value:audit.total},{label:'Total storage',value:format(audit.bytes)},{label:'Over 500 KB',value:audit.oversized}]" :key="item.label" class="rounded-xl border bg-white p-5"><p class="text-sm text-slate-600">{{item.label}}</p><p class="text-2xl font-black">{{item.value}}</p></div>
</div>
<section class="mb-6 rounded-xl border bg-white p-5"><h2 class="mb-4 text-lg font-bold">Image formats</h2><div v-for="row in audit.formats" :key="row.mime" class="flex justify-between border-b py-3"><span>{{row.mime}} ({{row.count}})</span><strong>{{format(row.bytes)}}</strong></div></section>
<section v-if="preview || previewError" class="mb-6 rounded-xl border bg-white p-5" aria-live="polite"><h2 class="font-bold">Compression preview</h2><p v-if="previewError" class="text-red-700">{{previewError}}</p><template v-if="preview"><p class="break-all">{{preview.name}}</p><p>Original: {{format(preview.originalBytes)}} · WebP: {{format(preview.compressedBytes)}}</p><p class="font-bold">Savings: {{preview.savingsPercent}}% · {{preview.width}} × {{preview.height}} px</p><p>{{preview.beneficial?"Smaller image available":"Original is smaller or equal"}}</p><p class="text-sm text-slate-500">Preview only. No stored image changed.</p></template></section><section class="rounded-xl border bg-white p-5"><h2 class="text-lg font-bold">Largest objects</h2><p class="mb-4 text-sm text-slate-600">Up to 200 objects exceeding 500 KB. No images are changed.</p><div class="overflow-x-auto"><table class="w-full text-left text-sm"><thead><tr><th>Storage path</th><th>Format</th><th>Size</th><th>Compression</th></tr></thead><tbody><tr v-for="row in audit.largest" :key="row.name" class="border-t"><td class="break-all py-3 pr-4">{{row.name}}</td><td>{{row.mime}}</td><td class="whitespace-nowrap">{{format(row.bytes)}}</td><td class="p-2"><button v-if="['image/jpeg','image/png'].includes(row.mime) && Number(row.bytes)<=10485760" class="rounded bg-blue-700 px-3 py-2 text-white disabled:opacity-50" :disabled="!!previewBusy" @click="previewImage(row.name)">{{previewBusy===row.name?'Compressing…':'Preview'}}</button></td></tr></tbody></table></div></section>
</template>
</main>
</template>
<script setup lang="ts">
definePageMeta({layout:"admin",middleware:["admin","superadmin"]});
const {adminFetch}=useAdminFetch();
const audit=ref<any>(null),busy=ref(false),error=ref("");
const format=(bytes:number)=> (Number(bytes)/1048576).toFixed(2)+" MiB";
async function load(){busy.value=true;error.value="";try{audit.value=await adminFetch("/api/admin/sandbox/images");}catch{error.value="Unable to load image audit.";}finally{busy.value=false;}}
const preview=ref<any>(null),previewBusy=ref(""),previewError=ref("");
async function previewImage(name:string){if(previewBusy.value)return;previewBusy.value=name;preview.value=null;previewError.value="";try{preview.value=await adminFetch("/api/admin/sandbox/image-preview",{method:"POST",body:{name}});}catch{previewError.value="Unable to compress this image for preview.";}finally{previewBusy.value="";}}
onMounted(load);
</script>
