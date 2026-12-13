import {getAdminSupabase,requireSuperAdmin} from "~~/server/utils/adminAuth";
export default defineEventHandler(async event=>{
 await requireSuperAdmin(event);
 setHeader(event,"Cache-Control","no-store");
 const {data,error}=await getAdminSupabase().rpc("devkc_image_audit");
 if(error) throw createError({statusCode:500,statusMessage:"Image audit unavailable"});
 const candidates=await getAdminSupabase().rpc("devkc_bulk_image_candidates");
 if(candidates.error)throw createError({statusCode:500,statusMessage:"Unable to load eligible images"});
 return {...data,candidates:candidates.data};
});
