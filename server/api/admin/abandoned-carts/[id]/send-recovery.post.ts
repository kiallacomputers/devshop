import { getAdminSupabase, requireAdmin } from "~~/server/utils/adminAuth";
import { sendDomainEmail, escapeHtml } from "~~/server/utils/domainEmail";
import { getSiteOrigin } from "~~/server/utils/siteUrl";
export default defineEventHandler(async(event)=>{await requireAdmin(event);
const id=String(getRouterParam(event,'id')||'');
const db=getAdminSupabase();
const {data:c,error}=await db.from('abandoned_carts').select('*').eq('id',id).single();
if(error||!c)throw createError({statusCode:404,statusMessage:'Cart not found'});

const now = new Date().toISOString();
const cutoff = new Date(Date.now()-86400000).toISOString();
if (c.status !== 'abandoned' || !c.customer_email?.trim() || !c.recovery_token ||
    !Array.isArray(c.items) || !c.items.length || c.order_id || c.converted_at ||
    !(Date.parse(c.last_activity_at) <= Date.now()-3600000) ||
    (c.recovery_email_sent_at && Date.parse(c.recovery_email_sent_at) > Date.parse(cutoff))) {
  throw createError({statusCode:409,statusMessage:'Cart is unavailable or was contacted in the last 24 hours.'});
}
const url=`${getSiteOrigin(event)}/cart-recovery/${c.recovery_token}`;
const rows=(c.items||[]).map((x:any)=>`<tr><td style="padding:8px;border-bottom:1px solid #e2e8f0">${escapeHtml(x.name)}${x.variantName?` - ${escapeHtml(x.variantName)}`:''}</td><td style="padding:8px;text-align:center;border-bottom:1px solid #e2e8f0">${Number(x.quantity||1)}</td><td style="padding:8px;text-align:right;border-bottom:1px solid #e2e8f0">$${(Number(x.price||0)*Number(x.quantity||1)).toFixed(2)}</td></tr>`).join('');
const {data:claim,error:claimError} = await db.from('abandoned_carts')
  .update({recovery_email_sent_at:now,recovery_email_count:Number(c.recovery_email_count||0)+1,updated_at:now})
  .eq('id',id).eq('status','abandoned').eq('last_activity_at',c.last_activity_at)
  .eq('customer_email',c.customer_email).eq('recovery_token',c.recovery_token)
  .is('order_id',null).is('converted_at',null)
  .or('recovery_email_sent_at.is.null,recovery_email_sent_at.lte.'+cutoff)
  .select('id').maybeSingle();
if (claimError || !claim) throw createError({statusCode:409,statusMessage:'Cart changed or recovery already requested. Refresh the list.'});
try {
  await sendDomainEmail({to:{address:c.customer_email,name:c.customer_name},subject:'Your Kialla Computers cart is waiting',html:`<div style="font-family:Arial;max-width:680px;margin:auto"><h2>Kialla Computers</h2><p>Hi ${escapeHtml(c.customer_name||'there')},</p><p>You still have products saved in your Kialla Computers cart.</p><table style="width:100%;border-collapse:collapse"><tr><th align="left">Product</th><th>Qty</th><th align="right">Total</th></tr>${rows}</table><p style="font-size:20px;text-align:right"><strong>Cart value: $${Number(c.cart_value||0).toFixed(2)}</strong></p><p style="text-align:center;margin:28px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:13px 22px;border-radius:8px;font-weight:700">Return to my cart</a></p><p style="font-size:12px;color:#64748b">Prices and availability may change before checkout.</p></div>`});
} catch {
  const {error:rollbackError} = await db.from('abandoned_carts')
    .update({recovery_email_sent_at:c.recovery_email_sent_at,recovery_email_count:c.recovery_email_count})
    .eq('id',id).eq('recovery_email_sent_at',now);
  throw createError({statusCode:502,statusMessage:rollbackError ? 'Recovery failed. Check the cart before retrying.' : 'Recovery failed. Please retry.'});
}
return {ok:true};
});
