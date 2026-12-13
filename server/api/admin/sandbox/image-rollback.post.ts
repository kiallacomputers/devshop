import {getAdminSupabase,requireSuperAdmin} from "~~/server/utils/adminAuth";
export default defineEventHandler(async event=>{
 await requireSuperAdmin(event);setHeader(event,"Cache-Control","no-store");
 const body=await readBody(event);
 if(body?.confirm!==true||!Number.isSafeInteger(body.id)||body.id<1)throw createError({statusCode:400,statusMessage:"Invalid rollback request"});
 const {data,error}=await getAdminSupabase().rpc("devkc_rollback_image_replacement",{p_id:body.id});
 if(error)throw createError({statusCode:409,statusMessage:"Rollback not confirmed"});
 return {references:data};
});