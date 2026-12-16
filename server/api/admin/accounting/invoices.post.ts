import { getAdminSupabase, requireSuperAdmin } from '~~/server/utils/adminAuth'

export default defineEventHandler(async event => {
  await requireSuperAdmin(event)
  const b = await readBody(event)
  if (!b || typeof b.key !== 'string' || !/^[0-9a-f-]{36}$/i.test(b.key)
    || typeof b.name !== 'string' || !b.name.trim() || b.name.length > 160
    || typeof b.email !== 'string' || b.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)
    || !Array.isArray(b.lines) || !b.lines.length || b.lines.length > 50
    || b.lines.some((l:any) => typeof l?.description !== 'string' || !l.description.trim() || l.description.length > (l.labour === true ? 1024 : 250)
      || (l.product_id != null && (!Number.isSafeInteger(l.product_id) || l.product_id < 1))
      || l.qty > 9999 || (l.labour === true
        ? l.product_id != null || l.cents !== 12000 || !Number.isFinite(l.qty) || l.qty < 0.01 || Number(l.qty.toFixed(2)) !== l.qty
        : !Number.isInteger(l.qty) || l.qty < 1 || (l.labour != null && l.labour !== false))
      || !Number.isInteger(l.cents) || l.cents < 1 || l.cents > 99999999)
    || b.lines.reduce((s:number,l:any)=>s+Math.round(l.qty*l.cents),0)>999999999) {
    throw createError({statusCode:400,statusMessage:'Check customer details, quantities and prices.'})
  }
  const db = getAdminSupabase()
  const {data:id,error} = await db.rpc('issue_direct_invoice',{
    p_key:b.key, p_name:b.name.trim(), p_email:b.email, p_lines:b.lines
  })
  if (error) throw createError({statusCode:422,statusMessage:error.message==='Product unavailable'
    ? 'A selected product is no longer available. Choose another product.' : error.message==='Accounting period closed'
    ? 'The accounting period is closed.' : 'Unable to issue invoice. Check the accounting settings.'})
  const result = await db.from('accounting_invoices').select('*,accounting_invoice_lines(*)').eq('id',id).single()
  if (result.error || !result.data) throw createError({statusCode:503,statusMessage:'Invoice issued. Refresh the register to view it.'})
  return result.data
})
