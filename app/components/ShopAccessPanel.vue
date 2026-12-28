<template>
  <section class="mb-6 rounded border border-slate-200 bg-white p-6 space-y-4">
    <h2 class="text-xl font-black">Shop access</h2>
    <form v-if="network" class="space-y-4" @submit.prevent="save">
      <p>Your connection <strong>{{ network.ip || 'Unknown' }} · {{ network.country }}</strong></p>
      <label class="flex gap-2 items-center font-bold"><input type="checkbox" v-model="au"> Australia only</label>
      <p class="text-sm">When enabled, only Australian and trusted IPs can visit. Unknown countries are restricted. Blocked IPs always stay blocked. Payment and order callbacks still require verification.</p>
      <div class="grid gap-4 md:grid-cols-2">
        <label>Blocked IPs<textarea v-model="blocked" rows="4" class="block w-full border rounded p-2 font-mono text-sm" /></label>
        <label>Trusted IPs<textarea v-model="trusted" rows="4" class="block w-full border rounded p-2 font-mono text-sm" /></label>
      </div>
      <p class="text-sm">Enter one IPv4 or IPv6 address per line, or separate them with commas.</p>
      <button :disabled="busy" class="kc-btn-primary" type="submit">Save access rules</button>
    </form>
    <button class="kc-btn-secondary" :disabled="busy" @click="load">Reload settings and history</button>
    <p role="status">{{ message }}</p>
    <template v-if="network">
      <p class="text-sm">Review flags show other IPs for the same account in the two hours before checkout or on order confirmation within 24 hours. An IP change alone does not establish fraud.</p>
      <details v-for="group in groups" :key="group.key">
        <summary class="font-bold cursor-pointer">{{ group.title }}</summary>
        <div class="overflow-auto max-h-80 mt-2">
          <table class="w-full text-sm text-left">
            <thead><tr><th>Sydney time</th><th>IP address</th><th>Country</th><th>{{ group.key==='orders'?'Order':'Reason' }}</th></tr></thead>
            <tbody>
              <tr v-for="(row,i) in network[group.key]" :key="i" class="border-t">
                <td class="py-2">{{ new Date(row.created_at).toLocaleString('en-AU',{timeZone:'Australia/Sydney'}) }}</td>
                <td class="font-mono">{{ row.ip }}</td><td>{{ row.country }}</td><td>{{ row.order_id ? '#'+row.order_id : row.reason }}<div v-if="row.changes?.length" class="text-amber-800 font-bold">Review · {{ row.changes.join(', ') }}</div></td>
              </tr>
              <tr v-if="!network[group.key].length"><td colspan="4">No records yet.</td></tr>
            </tbody>
          </table>
        </div>
      </details>
    </template>
  </section>
</template>
<script setup lang="ts">
const {adminFetch}=useAdminFetch()
const endpoint='/api/admin/security/network'
const groups=[{key:'blocked',title:'Blocked requests · latest 100 within 30 days'},{key:'orders',title:'Order IPs · latest 100 within 90 days'}]
const network=ref<any>(null)
const au=ref(true), blocked=ref(''), trusted=ref(''), busy=ref(false), message=ref('')
async function load(){
  busy.value=true
  message.value=''
  try {
    const result=await adminFetch(endpoint)
    network.value=result
    au.value=result.rules.australia_only
    blocked.value=result.rules.blocked.join('\n')
    trusted.value=result.rules.trusted.join('\n')
  } catch { message.value='Could not load access settings.' }
  finally { busy.value=false }
}
async function save(){
  busy.value=true
  try {
    const result=await adminFetch(endpoint,{method:'PUT',body:{australia_only:au.value,blocked:blocked.value,trusted:trusted.value,version:network.value.rules.version}})
    network.value.rules.version=result.version
    message.value='Saved. Allow 30 seconds for changes to take effect.'
  } catch(e:any){ message.value=e.data?.statusMessage || 'Unable to save access rules.' }
  finally { busy.value=false }
}
onMounted(load)
</script>
