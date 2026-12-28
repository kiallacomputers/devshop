import {hasPrimary,needsAddressCheck} from '~~/shared/primaryAddress.mjs'

export default defineNuxtRouteMiddleware(async (to,from)=>{
  if (import.meta.server) return
  const verified=useState('primary-address-user',()=> '')
  const destination=useState('primary-address-destination',()=> '')
  if (from.path==='/auth/signin' || to.path==='/auth/signin') verified.value=''
  if (!needsAddressCheck(to.path)) return
  const client=useSupabaseClient()
  const {data:{session}}=await client.auth.getSession()
  if (!session) {
    verified.value=''
    destination.value=''
    return
  }
  if (verified.value===session.user.id && to.path!=='/shoppingcart') return
  try {
    const rows=await $fetch<any[]>('/api/account/addresses',{
      headers:{Authorization:'Bearer '+session.access_token},retry:0
    })
    if (hasPrimary(rows)) {
      verified.value=session.user.id
      return
    }
  } catch (error:any) {
    if ([401,403].includes(error?.response?.status))
      return navigateTo({path:'/auth/signin',query:{redirect:to.fullPath}},{replace:true})
    // The setup page can retry a failed lookup without asking for a duplicate address.
  }
  verified.value=''
  destination.value=to.fullPath
  return navigateTo('/primary-address',{replace:true})
})
