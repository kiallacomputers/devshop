import { sendMfaResetEmail } from "~~/server/utils/authEmail";
import { serverSupabaseClient } from "#supabase/server";
import { getAdminSupabase, requireSuperAdmin } from "~~/server/utils/adminAuth";
import { enforceRateLimit } from "~~/server/utils/rateLimit";
import { writeSecurityAudit } from "~~/server/utils/securityAudit";

export default defineEventHandler(async event => {
  setHeader(event, "Cache-Control", "no-store");
  const actor = await requireSuperAdmin(event);
  const actorId = actor.id || actor.sub;
  const client = await serverSupabaseClient(event);
  const { data: identity, error: identityError } = await client.auth.getUser();
  if (identityError || identity.user?.id !== actorId) throw createError({ statusCode: 403, statusMessage: "Verified session required" });
  const { data: assurance, error: assuranceError } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assuranceError || assurance?.currentLevel !== "aal2" || !assurance.currentAuthenticationMethods.some(m => typeof m !== "string" && m.method === "totp" && Math.abs(Date.now()/1000 - m.timestamp) <= 300)) {
    throw createError({ statusCode: 403, statusMessage: "Sign in again with your authenticator before resetting MFA" });
  }
  await enforceRateLimit(event, { bucket: "auth-mfa-admin-reset", identity: actorId, max: 5, windowSeconds: 3600 });
  const body = await readBody(event);
  const userId = typeof body?.userId === "string" ? body.userId : "";
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId) || reason.length < 10 || reason.length > 500 || body?.confirmed !== true) throw createError({ statusCode: 400, statusMessage: "User, confirmation and reset reason required" });
  if (userId.toLowerCase() === actorId.toLowerCase()) throw createError({ statusCode: 403, statusMessage: "Self-reset is not permitted" });
  const db = getAdminSupabase();
  const { data: target, error: targetError } = await db.auth.admin.getUserById(userId);
  if (targetError || !target.user) throw createError({ statusCode: 404, statusMessage: "User not found" });
  const { data: factors, error: factorError } = await db.auth.admin.mfa.listFactors({ userId });
  if (factorError) throw createError({ statusCode: 503, statusMessage: "Unable to retrieve authenticators" });
  await writeSecurityAudit(event, { action: "admin.mfa.reset_requested", actorId, severity: "critical", details: { targetUserId: userId, reason } });
  const { error: cleanupError } = await db.from("kc_mfa_recovery_codes").delete().eq("user_id", userId);
  if (cleanupError) throw createError({ statusCode: 503, statusMessage: "Unable to invalidate recovery codes" });
  for (const factor of factors.factors) {
    const { error } = await db.auth.admin.mfa.deleteFactor({ userId, id: factor.id });
    if (error) {
      await writeSecurityAudit(event, { action: "admin.mfa.reset_failed", actorId, severity: "critical", outcome: "failure", details: { targetUserId: userId } });
      throw createError({ statusCode: 503, statusMessage: "Reset incomplete. Review user factors before retrying." });
    }
  }
  await writeSecurityAudit(event, { action: "admin.mfa.reset_completed", actorId, severity: "critical", details: { targetUserId: userId, reason, removedFactors: factors.factors.length } });
  try {
    if (!target.user.email) throw new Error("No email");
    await sendMfaResetEmail(target.user.email);
  } catch {
    await writeSecurityAudit(event, { action: "auth.mfa.notification_failed", severity: "warning", outcome: "failure", details: { targetUserId: userId } });
  }
  return { success: true, removedFactors: factors.factors.length };
});
