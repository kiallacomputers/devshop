import { getAdminSupabase, requireSuperAdmin } from '~~/server/utils/adminAuth'
export default defineEventHandler(async event=>{
  await requireSuperAdmin(event)
  setResponseHeader(event,'Cache-Control','private, no-store')
  if((await readBody(event))?.action!=='history')
    throw createError({statusCode:409,statusMessage:'Manage supplier imports in KC Accounting.'})
  const {data,error}=await getAdminSupabase().rpc('dev_accounting_pull_history')
  if(error)throw createError({statusCode:503,statusMessage:'Sync history unavailable.'})
  return {runs:data}
})
