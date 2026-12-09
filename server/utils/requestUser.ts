import type { H3Event } from "h3";
import { serverSupabaseClient, serverSupabaseUser } from "#supabase/server";
import { getAdminSupabase } from "~~/server/utils/adminAuth";

export async function getRequestUser(event: H3Event) {
  // First try the normal Nuxt/Supabase server session.
  try {
    const user: any = await serverSupabaseUser(event);
    if (user?.id || user?.sub) return user;
  } catch {
    // Fall through to bearer-token authentication below.
  }

  // Netlify/serverless requests can occasionally lose the cookie-backed
  // Supabase session. Accept the authenticated browser's bearer token too.
  const authorization = getHeader(event, "authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();

  if (!token) return null;

  try {
    const supabase = getAdminSupabase();
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) return null;
    return data.user;
  } catch {
    return null;
  }
}

export async function requireRequestUser(event: H3Event) {
  const user: any = await getRequestUser(event);
  const id = user?.id || user?.sub;

  if (!id) {
    throw createError({
      statusCode: 401,
      statusMessage: "You must be signed in.",
    });
  }

  const client = await serverSupabaseClient(event);
  const bearer = (getHeader(event, "authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  const { data: sessionData } = await client.auth.getSession();
  const token = sessionData.session?.access_token || bearer;
  if (!token) throw createError({ statusCode: 401, statusMessage: "Verified session required" });
  const admin = getAdminSupabase();
  const { data: identity, error: identityError } = await admin.auth.getUser(token);
  if (identityError || identity.user?.id !== String(id)) throw createError({ statusCode: 401, statusMessage: "Verified session required" });
  const { data: factors, error: factorError } = await admin.auth.admin.mfa.listFactors({ userId: String(id) });
  if (factorError || !factors) throw createError({ statusCode: 503, statusMessage: "Unable to verify account security" });
  // Decode only the exact token already validated by Auth above.
  const claims = JSON.parse(Buffer.from(token.split(".")[1] || "", "base64url").toString("utf8"));
  if (factors.factors.some(factor => factor.status === "verified") && claims.aal !== "aal2") {
    throw createError({ statusCode: 403, statusMessage: "Multi-factor authentication required" });
  }
  if (typeof claims.session_id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(claims.session_id)) throw createError({ statusCode: 401, statusMessage: "Invalid session" });
  const { data: active, error: sessionError } = await admin.rpc("kc_validate_auth_session", {
    p_user_id: String(id), p_session_id: claims.session_id,
    p_require_mfa: factors.factors.some(factor => factor.status === "verified"),
  });
  if (sessionError) throw createError({ statusCode: 503, statusMessage: "Unable to verify session" });
  if (active !== true) throw createError({ statusCode: 401, statusMessage: "Session expired or revoked" });
  return { ...user, id: String(id) };
}
