import { getAdminSupabase } from "~~/server/utils/adminAuth";
import { getPricingLevelForEvent, getStandardPricingLevel, calculateBaseCustomerPrice, calculateVariantCustomerPrice, effectivePricingMarkupPercent } from "~~/server/utils/customerPricing";
import { enforceRateLimit } from "~~/server/utils/rateLimit";
export default defineEventHandler(async event => {
  setResponseHeader(event,"Cache-Control","private, no-store");
  await enforceRateLimit(event,{bucket:"catalogue-page",max:120,windowSeconds:300});
  const q=getQuery(event);
  const ids=String(q.ids||"").split(",").map(Number);
  const page=Number(q.page||1), sort=String(q.sort||"price-asc");
  if(ids.length>500 || ids.some(id=>!Number.isSafeInteger(id)||id<=0)||!Number.isSafeInteger(page)||page<1||page>100000||!["price-asc","price-desc","name-asc","name-desc"].includes(sort)) throw createError({statusCode:400,statusMessage:"Invalid catalogue query"});
  const db=getAdminSupabase();
  const [level,standard]=await Promise.all([getPricingLevelForEvent(event),getStandardPricingLevel()]);
  const {data: result,error}=await db.rpc("catalogue_page_ids",{p_categories:ids,p_markup:level.markupPercent,p_standard:standard.markupPercent,p_sort:sort,p_page:page});
  if(error) throw createError({statusCode:500,statusMessage:"Catalogue query failed"});
  if(!result.ids.length) return {products:[],total:result.total,pricingLevel:level.name};
  const {data,error:loadError}=await db.from("products").select("id,name,slug,product_code,has_variants,blurb,price,oldPrice,stock,leader_stock_vic,leader_stock_nsw,leader_stock_qld,leader_stock_sa,leader_stock_wa,leader_stock_updated_at,active,featured,refurbished,images,category_id,categories(name),buy_price_ex_gst,pricing_level_markup_override_percent,product_variants(id,price,old_price,stock,active)").in("id",result.ids).eq("active",true);
  if(loadError) throw createError({statusCode:500,statusMessage:"Catalogue load failed"});
  const rows=new Map((data||[]).map((p:any)=>{
    const {buy_price_ex_gst,pricing_level_markup_override_percent,...safe}=p;
    const customer_price=calculateBaseCustomerPrice(buy_price_ex_gst,effectivePricingMarkupPercent(level.markupPercent,pricing_level_markup_override_percent),p.price,effectivePricingMarkupPercent(standard.markupPercent,pricing_level_markup_override_percent));
    return [String(p.id),{...safe,customer_price,product_variants:(p.product_variants||[]).filter((v:any)=>v.active!==false).map((v:any)=>({...v,customer_price:calculateVariantCustomerPrice({baseCustomerPrice:customer_price,storedBasePrice:p.price,variantPrice:v.price})}))}];
  }));
  return {products:result.ids.map((id:number)=>rows.get(String(id))).filter(Boolean),total:result.total,pricingLevel:level.name};
});
