import { requireSuperAdmin } from "~~/server/utils/adminAuth"
import { ensureInvoiceLink } from "~~/server/utils/onlineInvoice"
export default defineEventHandler(async event=>{
  await requireSuperAdmin(event)
  const {url}=await ensureInvoiceLink(Number(getRouterParam(event,"id")))
  return {url}
})