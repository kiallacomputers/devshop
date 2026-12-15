import { getAdminSupabase, requireSuperAdmin } from '~~/server/utils/adminAuth'
import { assertRefundSandbox } from '~~/server/utils/productCredit'

const operations = ['load','run','statement','report','preview','plan','billing','supplier','draft','hold','extend']
export default defineEventHandler(async event => {
  const admin:any = await requireSuperAdmin(event)
  assertRefundSandbox()
  setHeader(event,'Cache-Control','private, no-store')
  const b = await readBody(event)
  const bad = () => createError({statusCode:400,statusMessage:'Check the selected record, date and amount.'})
  if (!b || !operations.includes(b.op) || JSON.stringify(b).length>4096) throw bad()
  if (['supplier','preview','draft'].includes(b.op) && !/^[1-9]\d*$/.test(String(b.id))) throw bad()
  if (['hold','extend'].includes(b.op) && !/^(M[0-9a-f-]{36}|W\d+)$/.test(b.id)) throw bad()
  if (['billing','supplier'].includes(b.op) && typeof b.enabled!=='boolean') throw bad()
  if (b.op==='hold' && typeof b.paused!=='boolean') throw bad()
  if (b.op==='draft' && !/^[a-f0-9]{32}$/.test(b.version)) throw bad()
  if (b.op==='report' && !/^\d{4}-\d{2}$/.test(b.month)) throw bad()
  if (['plan','extend'].includes(b.op) && !/^\d{4}-\d{2}-\d{2}$/.test(b.due)) throw bad()
  if (b.op==='plan' && (!Number.isSafeInteger(b.cents) || ![1,3,12].includes(b.months) ||
      [b.customer,b.email,b.service].some(x=>typeof x!=='string'|| !x.trim()))) throw bad()
  const {data,error} = await getAdminSupabase().rpc('kc_activity',{b,who:admin.id || admin.sub})
  if(error || data==null){
    const safe=['Choose today or later','Choose a later date','Refresh the supplier preview','Nothing to order','Invalid month','Quote changed']
    throw createError({statusCode:409,statusMessage:safe.includes(error?.message||'') ? error!.message : 'Unable to complete this action. Refresh and check the details.'})
  }
  return data
})
