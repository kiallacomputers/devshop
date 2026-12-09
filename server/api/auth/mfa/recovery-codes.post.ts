import { randomBytes, createHash } from "node:crypto";
import { serverSupabaseClient } from "#supabase/server";
import { getAdminSupabase } from "~~/server/utils/adminAuth";
import { enforceRateLimit } from "~~/server/utils/rateLimit";
import { writeSecurityAudit } from "~~/server/utils/securityAudit";

export default defineEventHandler(async (event) => {
  setHeader(event, "Cache-Control", "no-store");
  const client = await serverSupabaseClient(event);
  const { data: identity, error: identityError } = await client.auth.getUser();
  if (identityError || !identity.user) throw createError({ statusCode: 401, statusMessage: "Authentication required" });
  const { data: assurance, error: assuranceError } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assuranceError || assurance?.currentLevel !== "aal2") throw createError({ statusCode: 403, statusMessage: "Authenticator verification required" });
  const userId = identity.user.id;
  await enforceRateLimit(event, { bucket: "auth-mfa-code-generation", identity: userId, max: 3, windowSeconds: 3600 });
  const db = getAdminSupabase();
  const codes = Array.from({ length: 10 }, () => randomBytes(16).toString("hex"));
  const hashes = codes.map(code => createHash("sha256").update(code).digest("hex"));
  const { error } = await db.rpc("kc_replace_mfa_recovery_codes", { p_user_id: userId, p_hashes: hashes });
  if (error) throw createError({ statusCode: 503, statusMessage: "Unable to generate recovery codes" });
  await writeSecurityAudit(event, { action: "auth.mfa.recovery_codes_generated", actorId: userId, severity: "warning" });
  return { codes };
});
