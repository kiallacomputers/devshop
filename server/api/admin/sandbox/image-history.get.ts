import {getAdminSupabase,requireSuperAdmin} from "~~/server/utils/adminAuth";
export default defineEventHandler(async event=>{
 await requireSuperAdmin(event);setHeader(event,"Cache-Control","no-store");
 const {data,error}=await getAdminSupabase().from("devkc_image_replacements").select("*").order("id",{ascending:false}).limit(200);
 if(error)throw createError({statusCode:500,statusMessage:"History unavailable"});
 return data;
});