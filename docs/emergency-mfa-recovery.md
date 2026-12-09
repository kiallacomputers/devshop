# Emergency SuperAdmin MFA recovery

Use ordinary single-use recovery codes first. Keep them offline in a protected password vault separate from the authenticator.

If all factors and recovery codes are lost, use the independently secured Supabase project owner account. Do not create a public bypass endpoint or shared emergency password.

1. Verify the account owner's identity using an independent channel. Record the incident and exact authentication UUID.
2. From a trusted workstation, access the Supabase project using an independently MFA-protected owner account. Use the supported Auth Admin MFA listFactors and deleteFactor operations with a server-only credential. Verify the exact user ID and email before deletion. Never expose credentials to the browser or commit them.
3. Invalidate remaining recovery codes for that UUID using the project SQL editor. Confirm all registered factors have been removed. Verified factor deletion revokes sessions; verify old access tokens are rejected by protected APIs before restoring access.
4. Notify the account owner, investigate unexpected activity, reset compromised passwords, and record the recovery in the incident log.
5. Sign in again, enrol a new authenticator, generate fresh recovery codes and verify access.

## Activation gate

Do not enable KC_REQUIRE_ADMIN_MFA until a separate test administrator has passed enrolment, recovery, reset, notification and revoked-session tests. Confirm the project owner can independently access Supabase. Keep mandatory enforcement disabled until these checks pass. If an emergency configuration rollback is necessary, restrict access to the shop administration service first, record the change, and restore enforcement immediately after recovery.

This runbook is not a tested recovery mechanism. Do not perform destructive tests on the sole production SuperAdmin.
