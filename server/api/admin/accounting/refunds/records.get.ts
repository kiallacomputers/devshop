import {getAdminSupabase,requireSuperAdmin} from "~~/server/utils/adminAuth";
export default defineEventHandler(async event=>{
 await requireSuperAdmin(event);setHeader(event,"Cache-Control","no-store");
 const id=Number(getQuery(event).order_id);
 if(!Number.isSafeInteger(id)||id<=0)throw createError({statusCode:400,statusMessage:"Invalid order"});
 const db=getAdminSupabase();
 const [a,b]=await Promise.all([db.from("accounting_refund_requests").select("*").eq("order_id",id).order("created_at",{ascending:false}),db.from("accounting_stripe_refunds").select("*").eq("order_id",id).order("id",{ascending:false})]);
 if(a.error||b.error)throw createError({statusCode:503,statusMessage:"Refund records unavailable"});
 const ids=(b.data||[]).map(r=>r.id);
 const notifications=ids.length?await db.from("accounting_refund_notification_queue").select("refund_id,status,created_at").in("refund_id",ids):{data:[],error:null};
 if(notifications.error)throw createError({statusCode:503,statusMessage:"Notification history unavailable"});
 return {requests:a.data,credits:b.data,notifications:notifications.data};
});