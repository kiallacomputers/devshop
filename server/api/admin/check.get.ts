import {
  getAdminUser,
} from "~~/server/utils/adminAuth";

export default defineEventHandler(
  async (event) => {
    const {
      user,
      isAdmin,
      isSuperAdmin,
      role,
      adminUser,
      securityGroup,
      permissions,
    } = await getAdminUser(event);

    const userId =
      user?.id ||
      user?.sub ||
      null;

    return {
      mfaRequired: isAdmin && process.env.KC_REQUIRE_ADMIN_MFA !== "false",
      authenticated: !!user,
      isAdmin,
      isSuperAdmin,
      role,
      user: user
        ? {
            id: userId,
            email:
              user.email || null,
          }
        : null,
      adminUser,
      securityGroup,
      permissions,
    };
  },
);
