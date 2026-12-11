<template>
  <div class="bg-amber-300 px-4 py-2 text-center text-xs font-black tracking-wide text-slate-950" role="status">SANDBOX / DEVELOPMENT — TEST TRANSACTIONS ONLY</div>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <AppDialogHost />
</template>
<script setup lang="ts">
useHead({ meta: [{ name: 'robots', content: 'noindex, nofollow, noarchive' }] });
</script>
<style>
.toast-enter-active,
.toast-leave-active {
  transition: all 0.3s ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateX(30px);
}
</style>
