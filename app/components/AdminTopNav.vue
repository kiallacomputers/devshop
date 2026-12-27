<template>
  <nav class="flex h-full items-center gap-1">
    <NuxtLink to="/admin" :class="topLink('/admin', true)">Dashboard</NuxtLink>
    <div v-for="group in visibleGroups" :key="group.key" class="relative">
      <button type="button" class="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-bold transition"
        :class="groupActive(group) ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'"
        @click.stop="openGroup=openGroup===group.key?null:group.key">
        {{ group.title }} <span class="text-xs" :class="openGroup===group.key?'rotate-180':''">⌄</span>
      </button>
      <div v-if="openGroup===group.key" class="absolute left-0 top-[calc(100%+10px)] z-[100] w-64 overflow-hidden rounded-xl border border-slate-700 bg-slate-900 p-2 shadow-2xl">
        <NuxtLink v-for="item in group.items" :key="item.to" :to="item.to"
          class="block rounded-lg px-3 py-2.5 text-sm font-semibold transition"
          :class="itemActive(item)?'bg-blue-600 text-white':'text-slate-300 hover:bg-slate-800 hover:text-white'"
          @click="openGroup=null">{{ item.label }}</NuxtLink>
      </div>
    </div>
  </nav>
</template>

<script setup lang="ts">
const route=useRoute();
const {isSuperAdmin,adminPermissions}=useAdminFetch();
const openGroup=ref<string|null>(null);
const can=(key:string)=>isSuperAdmin.value||adminPermissions.value?.[key]===true;
const groups=computed(()=>[
 {key:'product',title:'Product',items:[
  {label:'Catalogue',to:'/admin/products',exact:true,permission:'product.view'},{label:'Accounting Sync',to:'/admin/products/supplier-sync',permission:'product.view'},{label:'Product Reviews',to:'/admin/reviews',permission:'product.reviews'},{label:'Back in Stock',to:'/admin/back-in-stock',permission:'product.back_in_stock'}]},
 {key:'sales',title:'Sales',items:[{label:'Orders',to:'/admin/orders',permission:'sales.orders.view'},{label:'Customers',to:'/admin/customers',permission:'sales.customers.view'}]},
 {key:'administration',title:'Administration',items:[{label:'Admin Accounts',to:'/admin/accounts',permission:'administration.admin_accounts'},{label:'Security Groups',to:'/admin/security-groups',permission:'administration.security_groups'},{label:'Security Centre',to:'/admin/security',permission:'administration.security_centre'},{label:'Sandbox Control Centre',to:'/admin/sandbox',permission:'sandbox.manage'},{label:'Live Chat',to:'/admin/chat',permission:'administration.chat'},{label:'Storage Cleanup',to:'/admin/storage-cleanup',permission:'administration.storage_cleanup'}]},
 {key:'business',title:'Business',items:[{label:'Maintenance Mode',to:'/admin/maintenance',permission:'administration.maintenance'},{label:'Advertisements',to:'/admin/ads',permission:'business.ads'},{label:'Abandoned Carts',to:'/admin/abandoned-carts',permission:'business.abandoned_carts'},{label:'Analytics',to:'/admin/analytics',permission:'business.analytics'},{label:'Marketing & SEO',to:'/admin/marketing-seo',permission:'business.marketing_seo'},{label:'Google Shopping',to:'/admin/google-shopping',permission:'business.google_shopping'},{label:'Google Performance',to:'/admin/google-performance',permission:'business.google_performance'},{label:'Google Search',to:'/admin/google-search',permission:'business.google_search'},{label:'Google API Setup',to:'/admin/google-merchant-registration',permission:'business.google_api'},{label:'Facebook Share',to:'/admin/facebook-share',permission:'business.facebook'}]}
]);
const visibleGroups=computed(()=>groups.value.map(g=>({...g,items:g.items.filter((i:any)=>{
 const superOnly=['/admin/products/supplier-sync','/admin/maintenance','/admin/accounting/automation','/admin/accounting/refunds','/admin/sandbox','/admin/products/data-health','/admin/quotes','/admin/accounts','/admin/security-groups','/admin/security','/admin/storage-cleanup','/admin/pricing-levels','/admin/reports','/admin/marketing-seo','/admin/google-shopping','/admin/google-performance','/admin/google-search','/admin/google-merchant-registration'];
 if(superOnly.includes(i.to)&&!isSuperAdmin.value)return false; return can(i.permission);
})})).filter(g=>g.items.length));
const itemActive=(i:any)=>{const m=i.exact?route.path===i.to:route.path===i.to||route.path.startsWith(i.to+'/');const x=(i.exclude||[]).some((e:string)=>route.path===e||route.path.startsWith(e+'/'));return m&&!x};
const groupActive=(g:any)=>g.items.some(itemActive);
const topLink=(path:string,exact=false)=>['rounded-lg px-3 py-2 text-sm font-bold transition',((exact?route.path===path:route.path.startsWith(path))?'bg-blue-600 text-white':'text-slate-300 hover:bg-slate-800 hover:text-white')];
watch(()=>route.fullPath,()=>openGroup.value=null);
onMounted(()=>document.addEventListener('click',()=>openGroup.value=null));
</script>
