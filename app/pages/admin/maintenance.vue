<template>
  <section class="mx-auto max-w-3xl px-5 py-8 text-slate-900">
    <h1 class="text-3xl font-bold">Maintenance Mode</h1>
    <p class="mt-2 text-slate-600">Pause browsing and new orders. Admin access, account pages and existing invoice payments remain available.</p>
    <form v-if="revision" class="mt-6 space-y-6 border bg-white p-6 shadow-sm" @submit.prevent="save">
      <div class="flex items-center justify-between gap-4">
        <div><strong>Maintenance mode</strong><p class="text-sm text-slate-600">Current status: {{ current ? 'Under maintenance' : 'Open' }}</p></div>
        <button type="button" role="switch" aria-label="Maintenance mode" :aria-checked="enabled" :disabled="busy" @click="enabled=!enabled"
          class="rounded-full px-5 py-2 font-bold text-white" :class="enabled?'bg-orange-700':'bg-slate-600'">{{ enabled?'On':'Off' }}</button>
      </div>
      <label class="block font-semibold">Customer message
        <textarea v-model="message" required maxlength="500" rows="4" class="mt-2 block w-full border border-slate-300 p-3 font-normal"></textarea>
        <span class="text-xs font-normal text-slate-500">{{ message.length }} / 500</span>
      </label>
      <label v-if="enabled" class="block font-semibold">Expected reopening (Sydney time, optional)
        <input type="datetime-local" v-model="expected" class="mt-2 block w-full border border-slate-300 p-3 font-normal">
        <span class="text-sm font-normal text-slate-600">This is an estimate. The shop stays closed until you turn maintenance off and save.</span>
      </label>
      <button type="submit" :disabled="busy" class="bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50">{{ busy?'Saving…':enabled===current?'Save changes':enabled?'Save and close shop':'Save and reopen shop' }}</button>
    </form>
    <p role="status" class="mt-4 font-semibold" :class="failed?'text-red-700':'text-emerald-700'">{{ notice }}</p>
  </section>
</template>
<script setup lang="ts">
definePageMeta({layout:'admin',middleware:'admin'})
const {adminFetch}=useAdminFetch()
const enabled=ref(true),current=ref(true),message=ref(''),expected=ref(''),revision=ref(0)
const busy=ref(false),failed=ref(false),notice=ref('Loading settings…')
const paused=useState<boolean|null>('shopPaused',()=>null)
const api='/api/admin/maintenance'
function sydney(d:Date){
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d).replace(' ','T')
}
function fill(v:any){
  paused.value=current.value=enabled.value=v.enabled
  message.value=v.message
  expected.value=v.expected_at?sydney(new Date(v.expected_at)):''
  revision.value=v.revision
}
onMounted(async()=>{
  try{fill(await adminFetch(api));notice.value=''}
  catch{failed.value=true;notice.value='Unable to load settings. Check your SuperAdmin access and refresh.'}
})
async function save(){
  if(busy.value)return
  failed.value=true
  if(!message.value.trim()){notice.value='Enter a customer message.';return}
  let time=null
  if(enabled.value && expected.value){
    const matches=['+11:00','+10:00'].map(zone=>new Date(expected.value+zone)).filter(d=>Number.isFinite(d.getTime())&&sydney(d)===expected.value.slice(0,16))
    if(matches.length!==1||matches[0]!.getTime()<=Date.now()){notice.value='Choose a future Sydney time outside the daylight saving changeover or clear the time.';return}
    time=matches[0]!.toISOString()
  }
  busy.value=true
  notice.value=''
  try{
    fill(await adminFetch(api,{method:'POST',headers:{'x-shop-admin':'maintenance'},body:{enabled:enabled.value,message:message.value,expected_at:time,revision:revision.value}}))
    failed.value=false
    notice.value=current.value?'Saved. The shop is under maintenance.':'Saved. The shop is open.'
  }catch(e:any){notice.value=e.statusCode===409?'Settings changed elsewhere. Refresh before saving.':'Save could not be confirmed. Refresh to check the current status.'}
  finally{busy.value=false}
}
</script>