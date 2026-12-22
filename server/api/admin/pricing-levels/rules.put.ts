import {getAdminSupabase,requireSuperAdmin} from "~~/server/utils/adminAuth";
export default defineEventHandler(async event=>{
 await requireSuperAdmin(event);
 const body=await readBody(event),id=Number(body?.id),cap=body?.cap==null||body.cap===""?null:Number(body.cap),kind=body?.kind;
 if(!Number.isSafeInteger(id)||id<=0||!["product","category"].includes(kind)||(cap!==null&&(!Number.isFinite(cap)||cap<0||cap>100)))throw createError({statusCode:400,statusMessage:"Invalid rule"});
 const db=getAdminSupabase(),table=kind==="product"?"kc_discount_product_rules":"kc_discount_category_rules",col=kind==="product"?"product_id":"category_id";
 const {error}=await db.from(table).upsert({[col]:id,max_discount_percent:cap,excluded:body.excluded===true},{onConflict:col});
 if(error)throw createError({statusCode:500,statusMessage:error.message});
 return {ok:true};
});