import { createClient } from "@supabase/supabase-js";
export default async () => {
 const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
 if (process.env.DEVKC_AUTO_ACCOUNTING_RECOVERY !== "true") return new Response("Recovery disabled");
 if (url !== "https://jwnpjwgjmufxipttjqdp.supabase.co") return new Response("Sandbox isolation check failed", {status:503});
 const key = String(process.env.SUPABASE_SECRET_KEY || "").trim();
 if (!key) return new Response("Recovery configuration missing", {status:503});
 const db = createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data,error}=await db.rpc("retry_unposted_paid_orders");
 if(error) return new Response("Recovery failed",{status:500});
 return Response.json(data);
};
export const config = { schedule: "*/15 * * * *" };
