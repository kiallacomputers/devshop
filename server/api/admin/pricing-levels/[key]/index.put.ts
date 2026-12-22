import { getAdminSupabase, requireSuperAdmin } from "~~/server/utils/adminAuth";

const discountSettings=(body:any)=>{
 const keys=["discount_percent","min_margin_percent","min_profit","fee_percent","fee_fixed"];
 const defaults=[0,15,5,0,0];
 const values=Object.fromEntries(keys.map((k,i)=>[k,Number(body?.[k]??defaults[i])]));
 if(keys.some(k=>!Number.isFinite(values[k])||values[k]<0)||values.discount_percent>100||values.min_margin_percent+values.fee_percent*1.1>=100) throw createError({statusCode:400,statusMessage:"Invalid discount or profit protection settings."});
 return values;
};

export default defineEventHandler(async (event) => {
  await requireSuperAdmin(event);

  const key = String(getRouterParam(event, "key") || "").trim();
  const body = await readBody(event);
  const name = String(body?.name || "").trim().slice(0, 80);
  const markupPercent = 0;
  const settings=discountSettings(body);
  const sortOrder = Number(body?.sort_order || 0);
  const active = body?.active !== false;

  if (!key || !name) {
    throw createError({ statusCode: 400, statusMessage: "Pricing level and name are required." });
  }
  if (!Number.isFinite(markupPercent) || markupPercent < 0 || markupPercent > 1000) {
    throw createError({ statusCode: 400, statusMessage: "Markup must be between 0% and 1000%." });
  }
  if (key === "standard" || key === "staff") {
    throw createError({ statusCode: 400, statusMessage: "Standard is controlled by Accounting; Staff uses Family settings." });
  }

  const supabase = getAdminSupabase();
  const { data, error } = await supabase
    .from("customer_pricing_levels")
    .update({
      name,
      ...settings,
      sort_order: Number.isFinite(sortOrder) ? Math.round(sortOrder) : 0,
      active,
      updated_at: new Date().toISOString(),
    })
    .eq("key", key)
    .select("key,name,markup_percent,discount_percent,min_margin_percent,min_profit,fee_percent,fee_fixed,sort_order,active")
    .maybeSingle();

  if (error) {
    throw createError({ statusCode: 500, statusMessage: error.message });
  }
  if (!data) {
    throw createError({ statusCode: 404, statusMessage: "Pricing level not found." });
  }

  return data;
});
