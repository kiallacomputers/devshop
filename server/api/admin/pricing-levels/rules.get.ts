import {getAdminSupabase,requireSuperAdmin} from "~~/server/utils/adminAuth";
export default defineEventHandler(async event=>{
 await requireSuperAdmin(event);
 const q=getQuery(event),db=getAdminSupabase(),sku=String(q.sku||"").trim().slice(0,100),key=String(q.key||"family");
 const {data:categories,error}=await db.from("categories").select("id,name,parent_id,kc_discount_category_rules(max_discount_percent,excluded)").order("name");
 if(error) throw createError({statusCode:500,statusMessage:error.message});
 if(!sku)return {categories,products:[]};
 const {data:products,error:pe}=await db.from("products").select("id,name,product_code,category_id,price,kc_discount_product_rules(max_discount_percent,excluded)").ilike("product_code",sku.replace(/[%_\\]/g,"\\$&")).limit(15);
 if(pe)throw createError({statusCode:500,statusMessage:pe.message});
 if(!products?.length)return {categories,products:[]};
 const {data:preview,error:e}=await db.rpc("kc_priced_products",{p_key:key,p_ids:products.map(p=>p.id)});
 if(e)throw createError({statusCode:500,statusMessage:e.message});
 return {categories,products:products.map(p=>({...p,preview:preview?.find((r:any)=>r.id===p.id)?.details}))};
});