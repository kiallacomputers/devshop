<template>
 <div class="statement-wrap" aria-live="polite">
  <div class="flex flex-wrap items-center justify-between gap-2 pb-4 print:hidden">
   <button :disabled="busy" @click="emit('close')">Back</button>
   <div class="flex flex-wrap gap-2">
    <button :disabled="busy" @click="refresh">Refresh</button>
    <button v-if="doc" @click="printPage">Print</button>
    <a v-if="url" :href="url" :download="doc.filename">Download PDF</a>
    <button class="send" :disabled="busy||sent||!doc?.email" @click="send">{{sending?'Sending…':sent?'Statement processed':'Send Statement'}}</button>
   </div>
  </div>
  <p v-if="notice" role="status" class="mb-4 rounded-lg bg-blue-50 p-3 text-blue-900 print:hidden">{{notice}}</p>
  <p v-if="error" role="alert" class="mb-4 rounded-lg bg-red-50 p-3 text-red-800 print:hidden">{{error}}</p>
  <div v-if="doc" class="mb-4 flex flex-wrap items-center gap-3 print:hidden">
   <label class="font-bold">Account ageing
    <select class="ml-2 rounded-lg border bg-white p-2" v-model="choice" :disabled="busy">
     <option :value="null">Automatic ({{doc.automatic}} days)</option>
     <option v-for="d in [7,14,30]" :key="d" :value="d">{{d}} days</option>
    </select>
   </label>
   <button v-if="choice!==doc.saved" :disabled="busy" @click="saveTerms">Save for this account</button>
   <small>Statement only. Invoice due dates stay unchanged.</small>
  </div>
  <article v-if="doc" class="sheet">
   <header class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
    <div class="flex items-center gap-3">
     <img :src="'data:image/jpeg;base64,'+doc.logo" alt="" width="72" height="72">
     <div><strong class="text-lg font-black sm:text-2xl">KIALLA COMPUTERS</strong><p>Computer Sales, Service &amp; ICT Solutions</p></div>
    </div>
    <div><h2 class="font-black uppercase">Account statement</h2>{{doc.date}}</div>
   </header>
   <div class="my-6 flex flex-wrap justify-between gap-3">
    <div class="min-w-0 break-words"><h3 class="text-xs font-black">STATEMENT FOR</h3><p>{{doc.name}}</p><p>{{doc.email}}</p></div>
    <strong>{{doc.scope}}</strong>
   </div>
   <div class="overflow-x-auto">
   <table>
    <thead><tr><th>Invoice</th><th>Issued</th><th>Due</th><th>Days overdue</th><th>Invoiced</th><th>Paid</th><th>Balance</th></tr></thead>
    <tbody v-for="l in doc.lines" :key="l.number">
     <tr><td><strong>{{l.number}}</strong></td><td>{{l.issued}}</td><td>{{l.due}}</td><td :class="l.late?'font-bold text-amber-800':''">{{l.late||'—'}}</td><td>{{l.invoiced}}</td><td>{{l.paid}}</td><td><strong>{{l.balance}}</strong></td></tr>
     <tr v-if="l.details.length"><td colspan="7" class="notes"><p v-for="(s,i) in l.details" :key="i">{{s}}</p></td></tr>
    </tbody>
   </table>
   </div>
   <section class="age-summary">
    <h3 class="mb-3 text-xs font-black uppercase">Aged balance by invoice date</h3>
    <dl class="flex flex-wrap gap-y-3">
     <div v-for="band in doc.ageing" :key="band.label" class="flex-1 pr-2">
      <dt class="whitespace-nowrap text-xs">{{band.label}}</dt>
      <dd class="font-bold" :style="{color:band.color}">{{band.value}}</dd>
     </div>
    </dl>
   </section>
   <div class="ml-auto mt-6 max-w-xs space-y-2">
    <p class="flex justify-between gap-4">Overdue <span>{{doc.overdue}}</span></p>
    <p class="flex justify-between gap-4 border-t border-slate-800 pt-2 text-base font-black">Balance (AUD) <span>{{doc.balance}}</span></p>
   </div>
   <footer class="mt-8 text-xs">Refunds are shown separately from credits applied to the invoice balance.<br>Thank you for purchasing from Kialla Computers.</footer>
  </article>
 </div>
</template>
<script setup lang="ts">
const props=defineProps<{account?:string,invoiceId?:number}>()
const emit=defineEmits(['close'])
const {adminFetch}=useAdminFetch()
const dialog=useAppDialog()
const doc=ref<any>(),url=ref(''),notice=ref(''),error=ref(''),busy=ref(false),sending=ref(false),sent=ref(false)
const printPage=()=>window.print()
const choice=ref<number|null>(null)
async function saveTerms(){
 if(busy.value)return
 busy.value=true;error.value=''
 try{await api('terms')}
 catch(e:any){error.value=e.data?.statusMessage||'Unable to save account ageing.';return}
 finally{busy.value=false}
 await refresh()
}
const api=(action:string)=>adminFetch<any>('/api/admin/accounting/statement',{method:'POST',body:{action,days:choice.value,account:props.account,invoiceId:props.invoiceId,version:doc.value?.version}})
let disposed=false
function release(){if(url.value)URL.revokeObjectURL(url.value);url.value=''}
async function refresh(){
 if(busy.value)return
 busy.value=true;error.value='';notice.value='Preparing statement…';release();doc.value=null
 try{
  const result=await api('preview')
  if(disposed)return
  const bytes=Uint8Array.from(atob(result.pdf),s=>s.charCodeAt(0))
  choice.value=result.saved
  doc.value=result
  url.value=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}))
  sent.value=false
  notice.value=!result.email?'Email unavailable. Check for missing or different recipient addresses on the invoices.':result.delivery?'DevKC delivery is restricted to approved recipients.':'Sandbox simulation only. No email leaves DevKC.'
 }catch(e:any){notice.value='';error.value=e.data?.statusMessage||'Unable to load statement.'}
 finally{busy.value=false}
}
async function send(){
 if(!doc.value?.email||busy.value||sent.value)return
 busy.value=true
 try{
  if(!await dialog.confirm([doc.value.scope,doc.value.email,'Balance '+doc.value.balance,doc.value.delivery?'Send this PDF to the approved DevKC recipient?':'Simulate sending this PDF? No email will leave DevKC.'].join('\n'),{title:'Send Statement',confirmText:doc.value.delivery?'Send Statement':'Simulate send'}))return
  sending.value=true;error.value=''
  const result=await api('send')
  sent.value=true
  notice.value=result.delivery?'Statement emailed to '+doc.value.email+'.':'Statement recorded in the sandbox outbox with one PDF. No email was sent.'
 }catch(e:any){error.value=e.data?.statusMessage||'Unable to confirm statement delivery.'}
 finally{busy.value=false;sending.value=false}
}
onMounted(refresh)
onUnmounted(()=>{disposed=true;release()})
</script>
<style scoped>
.statement-wrap{min-width:0;color:#17243a;font-size:14px}
button,a{border:1px solid #cdd8e7;background:white;border-radius:9px;padding:9px 13px;font-weight:700;color:#1954ac}
button.send{background:#164ea9;color:white;border-color:#164ea9}
button:disabled{opacity:.55;cursor:default}
.sheet{margin:auto;max-width:920px;background:white;padding:clamp(14px,4vw,46px);border:1px solid #dde5ee;border-radius:12px;font-family:Arial,sans-serif;font-variant-numeric:tabular-nums}
table{width:100%;white-space:nowrap;text-align:left}
th,td{padding:10px 6px}
th{text-transform:uppercase;font-size:12px;border-bottom:1px solid #17243a}
th:nth-child(n+4),td:nth-child(n+4){text-align:right}
tbody{border-bottom:1px solid #cbd5e1;break-inside:avoid}
td.notes{padding-top:0;color:#475569;white-space:normal;overflow-wrap:anywhere;font-size:12px}
.age-summary{break-inside:avoid;margin-top:22px;padding:16px 0;border-block:1px solid #17243a}
.age-summary dl div{min-width:105px}
@media print{
 .age-summary dl div{min-width:0}
 .sheet table{font-size:8.5pt}
 .sheet th{font-size:8pt}
 @page{size:A4 portrait;margin:14mm}
 :global(body *){visibility:hidden}
 .sheet,.sheet *{visibility:visible!important}
 .sheet{position:absolute;top:0;left:0;width:100%;padding:0;border:none;font-size:10pt}
 .sheet div{overflow:visible}
 th,td{padding:6px 3px}
}
</style>