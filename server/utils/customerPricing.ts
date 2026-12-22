import type { H3Event } from "h3";
import { getAdminSupabase } from "~~/server/utils/adminAuth";
import { getRequestUser } from "~~/server/utils/requestUser";

export type PricingLevel = {
  key: string;
  name: string;
  markupPercent: number;
};

export const STANDARD_PRICING_LEVEL: PricingLevel = {
  key: "standard",
  name: "Standard",
  markupPercent: 20,
};

export const roundMoney = (value: number) =>
  Math.round((value + Number.EPSILON) * 100) / 100;

export const roundToNearestFive = (value: number) => {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.max(1, Math.round(value));
};

export const effectivePricingMarkupPercent = (levelMarkupPercent: unknown, productOverridePercent: unknown) => {
  const level = Number(levelMarkupPercent);
  const override = Number(productOverridePercent);
  return (Number.isFinite(level) ? level : 0) + (Number.isFinite(override) ? override : 0);
};

export const storedCustomerPrice = (value: unknown) => {
  const n=Number(value);
  return Number.isFinite(n)&&n>0 ? roundMoney(n) : 0;
};

export async function loadProtectedPrices(products: any[] | null | undefined, level: PricingLevel, supplierRrps?: Map<number,number>): Promise<Map<number,number>> {
  const ids=[...new Set((products||[]).map(p=>Number(p.id)).filter(id=>Number.isSafeInteger(id)&&id>0))];
  const result=new Map<number,number>();
  if (!ids.length) return result;
  const db=getAdminSupabase();
  for (let offset=0;offset<ids.length;offset+=250) {
    const {data,error}=await db.rpc("kc_priced_products",{p_key:level.key,p_ids:ids.slice(offset,offset+250)});
    if(error) throw createError({statusCode:503,statusMessage:"Customer pricing temporarily unavailable"});
    for(const row of data||[]) {
      result.set(Number(row.id),storedCustomerPrice(row.details?.price));
      const rrp=storedCustomerPrice(row.details?.rrp);
      if(rrp>0) supplierRrps?.set(Number(row.id),rrp);
    }
  }
  return result;
}

export const priceFromMap=(prices:Map<number,number>,product:any)=>prices.get(Number(product.id))??storedCustomerPrice(product.price);

export const calculateVariantCustomerPrice=({storedBasePrice,variantPrice}:{baseCustomerPrice:number;storedBasePrice:unknown;variantPrice:unknown})=>
  storedCustomerPrice(variantPrice)||storedCustomerPrice(storedBasePrice);

export async function getStandardPricingLevel(): Promise<PricingLevel> {
  const supabase = getAdminSupabase();
  const { data: level, error } = await supabase
    .from("customer_pricing_levels")
    .select("key,name,markup_percent,active")
    .eq("key", "standard")
    .eq("active", true)
    .maybeSingle();

  if (error) {
    if (error.code !== "42P01") {
      console.error("STANDARD CUSTOMER PRICING LEVEL ERROR:", error);
    }
    return STANDARD_PRICING_LEVEL;
  }

  if (!level) return STANDARD_PRICING_LEVEL;

  const markupPercent = Number(level.markup_percent);
  return {
    key: String(level.key),
    name: String(level.name),
    markupPercent: Number.isFinite(markupPercent)
      ? markupPercent
      : STANDARD_PRICING_LEVEL.markupPercent,
  };
}

export async function getPricingLevelForUser(userId?: string | null): Promise<PricingLevel> {
  const supabase = getAdminSupabase();
  let key = "standard";

  if (userId) {
    const { data: assignment, error: assignmentError } = await supabase
      .from("customer_pricing_assignments")
      .select("pricing_level_key")
      .eq("user_id", userId)
      .maybeSingle();

    if (assignmentError && assignmentError.code !== "42P01") {
      console.error("CUSTOMER PRICING ASSIGNMENT ERROR:", assignmentError);
    }

    key = String(assignment?.pricing_level_key || "standard");
  }

  const { data: level, error } = await supabase
    .from("customer_pricing_levels")
    .select("key,name,markup_percent,active")
    .eq("key", key)
    .eq("active", true)
    .maybeSingle();

  if (error) {
    // Allows the site to remain usable before the migration is applied.
    if (error.code !== "42P01") console.error("CUSTOMER PRICING LEVEL ERROR:", error);
    return STANDARD_PRICING_LEVEL;
  }

  if (!level) return STANDARD_PRICING_LEVEL;

  const markupPercent = Number(level.markup_percent);
  return {
    key: String(level.key),
    name: String(level.name),
    markupPercent: Number.isFinite(markupPercent) ? markupPercent : 20,
  };
}

export async function getPricingLevelForEvent(event: H3Event): Promise<PricingLevel> {
  const user: any = await getRequestUser(event);
  const userId = user?.id || user?.sub || null;
  return getPricingLevelForUser(userId ? String(userId) : null);
}

export async function getPricingLevelByKey(key?: string | null): Promise<PricingLevel> {
  const clean = String(key || "standard").trim() || "standard";
  const supabase = getAdminSupabase();
  const { data: level, error } = await supabase.from("customer_pricing_levels")
    .select("key,name,markup_percent,active").eq("key", clean).eq("active", true).maybeSingle();
  if (error || !level) return getStandardPricingLevel();
  const markupPercent=Number(level.markup_percent);
  return {key:String(level.key),name:String(level.name),markupPercent:Number.isFinite(markupPercent)?markupPercent:STANDARD_PRICING_LEVEL.markupPercent};
}
