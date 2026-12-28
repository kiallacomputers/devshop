<template>
  <AccountPage required-primary />
</template>
<script setup lang="ts">
import AccountPage from './account/index.vue'
definePageMeta({middleware:'auth'})
</script>
