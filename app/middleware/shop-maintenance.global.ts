export default defineNuxtRouteMiddleware(async to=>{
  if(import.meta.server || useNuxtApp().isHydrating || /^\/(admin|auth|login|account|invoice|payto-return|checkout\/success)(\/|$)/i.test(to.path)) return
  const state=await $fetch<{enabled:boolean}>('/api/maintenance-status',{retry:0}).catch(()=>({enabled:true}))
  if(state.enabled) return navigateTo(window.location.origin+to.fullPath,{external:true})
})
