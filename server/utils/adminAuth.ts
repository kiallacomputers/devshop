import { createClient } from "@supabase/supabase-js";
import type { H3Event } from "h3";
import { serverSupabaseClient, serverSupabaseUser } from "#supabase/server";
import { getHeader } from "h3";
import { FULL_ADMIN_PERMISSIONS, normaliseAdminPermissions, requestAdminPermission } from "~~/server/utils/adminPermissions";


export type AdminRole = "superadmin" | "admin";

// Reuse only the service client, never request identity or authorization results.
let serviceClient: ReturnType<typeof createClient> | undefined;
let serviceClientKey: string | undefined;
export const getAdminSupabase = () => {
  const config = useRuntimeConfig();

  const supabaseUrl =
    config.public?.supabaseUrl ||
    process.env.SUPABASE_URL;

  const supabaseSecretKey =
    config.supabaseSecretKey ||
    process.env.SUPABASE_SECRET_KEY;

  if (String(supabaseUrl || "").trim().replace(/\/+$/, "") !== "https://jwnpjwgjmufxipttjqdp.supabase.co") {
    throw createError({ statusCode: 503, statusMessage: "DevKC database isolation check failed." });
  }

  if (!supabaseUrl) {
    throw createError({
      statusCode: 500,
      statusMessage:
        "Supabase URL is not configured",
    });
  }

  if (!supabaseSecretKey) {
    throw createError({
      statusCode: 500,
      statusMessage:
        "Supabase secret key is not configured",
    });
  }

  if (serviceClient && serviceClientKey === supabaseSecretKey) return serviceClient;
  serviceClient = createClient(
    supabaseUrl,
    supabaseSecretKey,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    },
  );
  serviceClientKey = supabaseSecretKey;
  return serviceClient;
};

const resolveAdminUser = async (
  event: H3Event,
) => {
  let user: any = null;

  try {
    user = await serverSupabaseUser(event);
  } catch (error) {
    console.error("SUPABASE USER CHECK ERROR:", error);
    user = null;
  }

  // Netlify/serverless requests can occasionally lose the cookie-backed
  // Supabase session. Accept the authenticated browser bearer token as a
  // fallback, but always validate it with Supabase before checking admin role.
  if (!user) {
    const authorization = getHeader(event, "authorization") || "";
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim();

    if (token) {
      try {
        const supabase = getAdminSupabase();
        const { data, error } = await supabase.auth.getUser(token);
        if (!error && data?.user) user = data.user;
      } catch (error) {
        console.error("ADMIN BEARER USER CHECK ERROR:", error);
      }
    }
  }

  if (!user) {
    return {
      user: null,
      isAdmin: false,
      isSuperAdmin: false,
      role: null as AdminRole | null,
      adminUser: null,
      securityGroup: null,
      permissions: normaliseAdminPermissions(null),
    };
  }

  const userId = user.id || user.sub;

  if (
    !userId ||
    typeof userId !== "string"
  ) {
    return {
      user,
      isAdmin: false,
      isSuperAdmin: false,
      role: null as AdminRole | null,
      adminUser: null,
      securityGroup: null,
      permissions: normaliseAdminPermissions(null),
    };
  }

  const adminSupabase =
    getAdminSupabase();

  const {
    data: adminUser,
    error: adminError,
  } = await adminSupabase
    .from("admin_users")
    .select("id, email, created_at, role, security_group_id, admin_security_groups(id,name,permissions)")
    .eq("id", userId)
    .maybeSingle();

  if (adminError) {
    console.error(
      "ADMIN USER LOOKUP ERROR:",
      adminError,
    );

    return {
      user,
      isAdmin: false,
      isSuperAdmin: false,
      role: null as AdminRole | null,
      adminUser: null,
      securityGroup: null,
      permissions: normaliseAdminPermissions(null),
    };
  }

  const storedRole = String(adminUser?.role || "").toLowerCase();
  const role: AdminRole | null =
    storedRole === "superadmin"
      ? "superadmin"
      : storedRole === "admin"
        ? "admin"
        : null;

  const isAdmin =
    role === "admin" ||
    role === "superadmin";

  const isSuperAdmin =
    role === "superadmin";

  // Deny permissions by default; only superadmins receive unrestricted access.
  const group: any = (adminUser as any)?.admin_security_groups || null;
  const permissions = isSuperAdmin
    ? { ...FULL_ADMIN_PERMISSIONS }
    : normaliseAdminPermissions(group?.permissions);

  return {
    user,
    isAdmin,
    isSuperAdmin,
    role,
    adminUser,
    securityGroup: group ? { id: group.id, name: group.name } : null,
    permissions,
  };
};

// Reuse identity and role lookup only within the same HTTP request.
// Every new request still performs its own authentication and authorization.
const adminIdentityRequests = new WeakMap<H3Event, ReturnType<typeof resolveAdminUser>>();
export const getAdminUser = (event: H3Event) => {
  const existing = adminIdentityRequests.get(event);
  if (existing) return existing;
  const pending = resolveAdminUser(event);
  adminIdentityRequests.set(event, pending);
  return pending;
};

// Mandatory by default; explicit emergency configuration override only.
export const requireAdminMfa = async (event: H3Event, userId: string) => {
  const mandatory = process.env.KC_REQUIRE_ADMIN_MFA !== "false";
  const client = await serverSupabaseClient(event);
  const { data: sessionData } = await client.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) throw createError({ statusCode: 401, statusMessage: "Verified administrator session required" });
  const { data: identity, error: identityError } = await client.auth.getUser(token);
  if (identityError || identity.user?.id !== userId) throw createError({ statusCode: 403, statusMessage: "Verified administrator session required" });
  const { data: assurance, error } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !assurance) throw createError({ statusCode: 503, statusMessage: "Unable to verify administrator MFA" });
  const requireMfa = mandatory || assurance.nextLevel === "aal2";
  const claims = JSON.parse(Buffer.from(token.split(".")[1] || "", "base64url").toString("utf8"));
  if (requireMfa && (claims.aal !== "aal2" || assurance.currentLevel !== "aal2" || assurance.nextLevel !== "aal2")) throw createError({ statusCode: 403, statusMessage: "Administrator MFA required" });
  if (typeof claims.session_id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(claims.session_id)) throw createError({ statusCode: 401, statusMessage: "Invalid session" });
  const { data: active, error: sessionError } = await getAdminSupabase().rpc("kc_validate_auth_session", {
    p_user_id: userId, p_session_id: claims.session_id, p_require_mfa: requireMfa,
  });
  if (sessionError) throw createError({ statusCode: 503, statusMessage: "Unable to verify session" });
  if (active !== true) throw createError({ statusCode: 401, statusMessage: "Session expired or revoked" });
};

export const requireAdmin = async (
  event: H3Event,
) => {
  const result =
    await getAdminUser(event);

  if (!result.user) {
    await (await import("~~/server/utils/securityAudit")).writeSecurityAudit(event, { action: "admin.access", outcome: "denied", severity: "warning", details: { reason: "unauthenticated" } });
    throw createError({
      statusCode: 401,
      statusMessage:
        "Authentication required",
    });
  }

  if (!result.isAdmin) {
    await (await import("~~/server/utils/securityAudit")).writeSecurityAudit(event, {
      action: "admin.access", outcome: "denied", severity: "warning",
      actorId: (result.user as any)?.id || (result.user as any)?.sub || null,
      actorEmail: (result.user as any)?.email || null, details: { reason: "not_admin" },
    });
    throw createError({
      statusCode: 403,
      statusMessage:
        "Administrator access required",
    });
  }

  await requireAdminMfa(event, result.user.id || result.user.sub);
  const requiredPermission = requestAdminPermission(event);
  const allowedByGroup = !requiredPermission || (Array.isArray(requiredPermission)
    ? requiredPermission.some((permission) => result.permissions?.[permission] === true)
    : result.permissions?.[requiredPermission] === true);
  if (!result.isSuperAdmin && !allowedByGroup) {
    await (await import("~~/server/utils/securityAudit")).writeSecurityAudit(event, {
      action: "admin.permission", outcome: "denied", severity: "warning",
      actorId: (result.user as any)?.id || (result.user as any)?.sub || null,
      actorEmail: (result.user as any)?.email || null,
      details: { reason: "security_group_denied", permission: requiredPermission },
    });
    throw createError({ statusCode: 403, statusMessage: "Your security group does not allow this action." });
  }

  (event.context as any).securityAuditActor = {
    id: (result.user as any)?.id || (result.user as any)?.sub || null,
    email: (result.user as any)?.email || result.adminUser?.email || null,
    role: result.role,
  };

  return result.user;
};

export const requireSuperAdmin = async (
  event: H3Event,
) => {
  const result =
    await getAdminUser(event);

  if (!result.user) {
    await (await import("~~/server/utils/securityAudit")).writeSecurityAudit(event, { action: "superadmin.access", outcome: "denied", severity: "warning", details: { reason: "unauthenticated" } });
    throw createError({
      statusCode: 401,
      statusMessage:
        "Authentication required",
    });
  }

  if (!result.isSuperAdmin) {
    await (await import("~~/server/utils/securityAudit")).writeSecurityAudit(event, {
      action: "superadmin.access", outcome: "denied", severity: "critical",
      actorId: (result.user as any)?.id || (result.user as any)?.sub || null,
      actorEmail: (result.user as any)?.email || null, details: { reason: "insufficient_role" },
    });
    throw createError({
      statusCode: 403,
      statusMessage:
        "SuperAdmin access required",
    });
  }

  await requireAdminMfa(event, result.user.id || result.user.sub);
  (event.context as any).securityAuditActor = {
    id: (result.user as any)?.id || (result.user as any)?.sub || null,
    email: (result.user as any)?.email || result.adminUser?.email || null,
    role: result.role,
  };

  return result.user;
};
