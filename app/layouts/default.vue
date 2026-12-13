<template>
  <div class="min-h-screen bg-[#f5f8fc] flex flex-col">
    <Header v-if="!isAdminPreview" />
    <div class="flex-1"><slot /></div>
    <Footer v-if="!isAdminPreview" />
    <LazyChatWidget v-if="!isAdminPreview" hydrate-on-idle />
  </div>
</template>

<script setup lang="ts">
const route = useRoute();
const isAdminPreview = computed(() => route.query.adminPreview === "1");
</script>
