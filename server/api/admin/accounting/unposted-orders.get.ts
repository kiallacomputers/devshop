import { getAdminSupabase, requireSuperAdmin } from "~~/server/utils/adminAuth";
export default defineEventHandler(async (event) => {
 await requireSuperAdmin(event);
 setHeader(event,"Cache-Control","no-store");
 const {data,error}=await getAdminSupabase().rpc("list_unposted_paid_orders");
 if(error) throw createError({statusCode:500,statusMessage:"Unable to check unposted paid orders",cause:error});
 return data || [];
});
