import { sendMfaResetEmail } from "~~/server/utils/authEmail";
import { createHash } from "node:crypto";
import { serverSupabaseClient } from "#supabase/server";
import { getAdminSupabase } from "~~/server/utils/adminAuth";
import { enforceRateLimit } from "~~/server/utils/rateLimit";
import { writeSecurityAudit } from "~~/server/utils/securityAudit";

export default defineEventHandler(async event => {
  setHeader(event, "Cache-Control", "no-store");
  await enforceRateLimit(event, { bucket: "auth-mfa-recover-ip", max: 10, windowSeconds: 900 });
  const client = await serverSupabaseClient(event);
  const { data: identity, error: identityError } = await client.auth.getUser();
  if (identityError || !identity.user) throw createError({ statusCode: 401, statusMessage: "Authentication required" });
  const userId = identity.user.id;
  await enforceRateLimit(event, { bucket: "auth-mfa-recover-account", identity: userId, max: 5, windowSeconds: 3600 });
  const { data: assurance, error: assuranceError } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assuranceError || assurance?.currentLevel !== "aal1" || assurance.nextLevel !== "aal2") throw createError({ statusCode: 403, statusMessage: "Recovery unavailable" });
  const methods = assurance.currentAuthenticationMethods;
  if (!methods.some(method => typeof method !== "string" && method.method === "password" && Math.abs(Date.now()/1000 - method.timestamp) <= 300)) throw createError({ statusCode: 403, statusMessage: "Sign in again before recovery" });
  const body = await readBody(event);
  const code = typeof body?.code === "string" ? body.code.trim().toLowerCase() : "";
  if (!/^[a-f0-9]{32}$/.test(code)) throw createError({ statusCode: 400, statusMessage: "Invalid recovery code" });
  const db = getAdminSupabase();
  const { data: factors, error: factorError } = await db.auth.admin.mfa.listFactors({ userId });
  if (factorError || !factors?.factors.some(f => f.status === "verified")) throw createError({ statusCode: 503, statusMessage: "Recovery unavailable" });
  const { data: consumed, error } = await db.rpc("kc_consume_mfa_recovery_code", { p_user_id: userId, p_code_hash: createHash("sha256").update(code).digest("hex") });
  if (error || consumed !== true) {
    await writeSecurityAudit(event, { action: "auth.mfa.recovery_denied", actorId: userId, outcome: "denied", severity: "warning" });
    throw createError({ statusCode: 403, statusMessage: "Recovery unsuccessful" });
  }
  for (const factor of factors.factors) {
    const { error: deletionError } = await db.auth.admin.mfa.deleteFactor({ userId, id: factor.id });
    if (deletionError) {
      await writeSecurityAudit(event, { action: "auth.mfa.recovery_failed", actorId: userId, outcome: "failure", severity: "critical" });
      throw createError({ statusCode: 503, statusMessage: "Recovery incomplete. Contact support." });
    }
  }
  const { error: cleanupError } = await db.from("kc_mfa_recovery_codes").delete().eq("user_id", userId);
  await writeSecurityAudit(event, { action: "auth.mfa.recovered", actorId: userId, severity: "critical", details: { cleanupSucceeded: !cleanupError } });
  try {
    if (!identity.user.email) throw new Error("No email");
    await sendMfaResetEmail(identity.user.email);
  } catch {
    await writeSecurityAudit(event, { action: "auth.mfa.notification_failed", severity: "warning", outcome: "failure", details: { targetUserId: userId } });
  }
  return { success: true, signInAgain: true };
});
