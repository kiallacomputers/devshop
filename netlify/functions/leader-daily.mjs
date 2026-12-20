import { createClient } from '@supabase/supabase-js'
import { runLeader } from '../../server/services/leader.mjs'

export default async () => {
  if(process.env.LEADER_SYNC_ENABLED!=='true') return
  const url=process.env.SUPABASE_URL?.replace(/\/+$/,'')
  if(url!=='https://jwnpjwgjmufxipttjqdp.supabase.co'||!process.env.SUPABASE_SECRET_KEY)
    throw new Error('Check DevKC database configuration.')
  const db=createClient(url,process.env.SUPABASE_SECRET_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
  const result=await runLeader(db,process.env.LEADER_FEED_URL,'Scheduled',false)
  if(result.issue) throw new Error(result.issue)
}
export const config={schedule:'0 19 * * *'}
