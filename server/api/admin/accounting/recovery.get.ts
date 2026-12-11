import { getAdminSupabase, requireSuperAdmin } from "~~/server/utils/adminAuth";
export default defineEventHandler(async event => {
 await requireSuperAdmin(event);
 setHeader(event,"Cache-Control","no-store");
 const db=getAdminSupabase();
 const [pending,history]=await Promise.all([db.rpc("list_unposted_paid_orders"),db.from("accounting_recovery_attempts").select("order_id,attempts,last_attempt_at,last_error_code,recovered_at").order("last_attempt_at",{ascending:false}).limit(500)]);
 if(pending.error||history.error) throw createError({statusCode:500,statusMessage:"Unable to load accounting recovery"});
 const rows=history.data||[];
 const ids=rows.map(x=>x.order_id);
 const invoices=ids.length?await db.from("accounting_invoices").select("order_id,invoice_number").in("order_id",ids):{data:[],error:null};
 if(invoices.error) throw createError({statusCode:500,statusMessage:"Unable to verify recovered invoices"});
 return {pending:pending.data||[],history:rows,invoices:invoices.data||[]};
});
