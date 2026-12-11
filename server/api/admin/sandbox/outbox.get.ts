import { getAdminSupabase, requireSuperAdmin } from "~~/server/utils/adminAuth";
export default defineEventHandler(async event=>{
 await requireSuperAdmin(event);
 setHeader(event,"Cache-Control","no-store");
 const config=useRuntimeConfig(event);
 if(String(config.public.supabaseUrl || process.env.SUPABASE_URL || "").replace(/\/+$/,"")!=="https://jwnpjwgjmufxipttjqdp.supabase.co") throw createError({statusCode:503,statusMessage:"Sandbox isolation check failed"});
 const {data,error}=await getAdminSupabase().from("devkc_email_outbox").select("id,created_at,category,recipient_count,attachment_count").gte("created_at",new Date(Date.now()-7*86400000).toISOString()).order("created_at",{ascending:false}).limit(100);
 if(error) throw createError({statusCode:503,statusMessage:"Outbox unavailable"});
 return {rows:data||[]};
});
