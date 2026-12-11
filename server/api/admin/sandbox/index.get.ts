import { getAdminSupabase, requireSuperAdmin } from "~~/server/utils/adminAuth";
export default defineEventHandler(async (event) => {
  await requireSuperAdmin(event);
  setHeader(event, "Cache-Control", "no-store");
  const config = useRuntimeConfig(event);
  const expected = "https://jwnpjwgjmufxipttjqdp.supabase.co";
  const url = String(config.public.supabaseUrl || process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  if (url !== expected) throw createError({statusCode:503,statusMessage:"Sandbox database isolation check failed"});
  const db = getAdminSupabase();
  const results = await Promise.all(["products","orders","admin_users"].map(async table => {
    const {count,error} = await db.from(table).select("*",{count:"exact",head:true});
    return {table,count:error ? null : count,ok:!error};
  }));
  const key = String(process.env.STRIPE_SECRET_KEY || config.stripeSecretKey || "").trim();
  const webhook = String(process.env.STRIPE_WEBHOOK_SECRET || config.stripeWebhookSecret || "").trim();
  return {
    environment:"DevKC Sandbox",
    checkedAt:new Date().toISOString(),
    checks:[
      {label:"Approved database URL",status:"pass",detail:"Sandbox project only"},
      {label:"Database read access",status:results.every(r=>r.ok)?"pass":"fail",detail:"Read-only table probes"},
      {label:"Stripe test key",status:/^(sk|rk)_test_\S+$/.test(key)?"pass":"fail",detail:"Key format only; account not verified"},
      {label:"Stripe webhook secret",status:webhook.startsWith("whsec_")?"pass":"pending",detail:"Format only; delivery not verified"},
      {label:"Site URL",status:String(config.public.siteUrl).replace(/\/+$/,"")==="https://devkc.kiallacomputers.com.au"?"pass":"fail",detail:"Configured public origin"},
      {label:"Facebook and Merchant API",status:"pending",detail:"Code blocks implemented; runtime tests outstanding"},
      {label:"Email delivery",status:"pending",detail:"Recipient restrictions implemented; delivery test outstanding"}
    ], tables:results
  };
});
