import { getAdminSupabase, requireSuperAdmin } from '~~/server/utils/adminAuth'
import { runLeader } from '~~/server/services/leader.mjs'

export default defineEventHandler(async event => {
  setResponseHeader(event,'Cache-Control','private, no-store')
  const user = await requireSuperAdmin(event)
  const db = getAdminSupabase()
  const body = await readBody(event)
  const link = process.env.LEADER_FEED_URL
  const scheduled = !!link && process.env.LEADER_SYNC_ENABLED === 'true'
  switch(body?.action) {
    case 'history': {
      const [history,latest] = await Promise.all([
        db.from('leader_feed_runs').select('id,started,source,issue,matched').order('id',{ascending:false}).limit(10),
        db.from('leader_feed_runs').select('id,started,changes,missing').is('issue',null).order('id',{ascending:false}).limit(1).maybeSingle()
      ])
      if(history.error || latest.error) return {issue:'Unable to load Leader history.'}
      return {configured:!!link,scheduled,runs:history.data,latest:latest.data}
    }
    case 'test':
    case 'sync':
      return runLeader(db,link,'Manual',body.action==='test')
    case 'approve':
    case 'skip': {
      if(!Number.isSafeInteger(body.run) || !Array.isArray(body.skus) || !body.skus.length ||
        body.skus.length>100 || body.skus.some((s:unknown)=>typeof s!=='string'||s.length>150))
        return {issue:'Select between 1 and 100 current prices.'}
      const {data,error}=await db.rpc('leader_review',{run_id:body.run,selected:body.skus,
        decision:body.action,actor:user.id || user.sub})
      if(error) return {issue:error.message==='stale'?'The run or product changed. Refresh and review current prices.':'Could not confirm approval. Refresh the list before retrying.'}
      return {reviewed:data}
    }
    default: throw createError({statusCode:400,statusMessage:'Invalid Leader action'})
  }
})
