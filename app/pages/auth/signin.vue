<template>
  <div class="w-full">
    <div class="kc-panel w-full p-6 sm:p-8">
      <p class="kc-eyebrow">Customer account</p>
      <h1 class="kc-title mt-1 text-3xl">Sign in</h1>
      <p class="mb-7 mt-2 text-sm text-slate-500">Manage your orders, delivery addresses, wishlist and account details.</p>

      <div
        v-if="loginSuccessful"
        class="flex min-h-[285px] flex-col items-center justify-center text-center"
        role="status"
        aria-live="polite"
      >
        <div class="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-3xl font-black text-emerald-700">
          ✓
        </div>
        <h2 class="mt-5 text-xl font-black text-slate-900">Signed in successfully</h2>
        <p class="mt-2 text-sm font-medium text-slate-500">{{ successRedirectMessage }}</p>
        <div class="mt-5 h-5 w-5 animate-spin rounded-full border-2 border-slate-200 border-t-blue-600" aria-hidden="true"></div>
      </div>

      <form v-else-if="mfaFactorId && recovering" class="space-y-5" @submit.prevent="recoveryConfirm = true">
        <h2 class="text-xl font-bold">Recover your account</h2>
        <p>Enter one of your saved recovery codes. This removes your old authenticator and requires you to sign in again.</p>
        <input v-model="recoveryCode" type="password" autocomplete="off" maxlength="32" pattern="[a-fA-F0-9]{32}" class="w-full border px-4 py-3" aria-label="Recovery code" required />
        <p v-if="errorMessage" role="alert">{{ errorMessage }}</p>
        <button type="submit" :disabled="loading" class="kc-btn-primary w-full">Reset authenticator</button>
        <button type="button" :disabled="loading" class="kc-link" @click="recovering = false; recoveryCode = ''; errorMessage = ''">Back to authenticator</button>
      </form>
      <form v-else-if="mfaFactorId" class="space-y-5" @submit.prevent="verifyMfa">
        <h2 class="text-xl font-bold">Two-factor authentication</h2>
        <p class="text-sm text-slate-600">Enter the six-digit code from your authenticator app.</p>
        <input v-focus-code v-model="mfaCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" class="w-full border px-4 py-3" aria-label="Authenticator code" required />
        <div v-if="errorMessage" class="kc-alert kc-alert-error" role="alert">{{ errorMessage }}</div>
        <button type="submit" :disabled="loading" class="kc-btn-primary w-full min-h-[48px]">Verify code</button>
        <button type="button" :disabled="loading" class="kc-link" @click="recovering = true; mfaCode = ''; errorMessage = ''">Lost access to your authenticator?</button>
      </form>
      <form v-else class="space-y-5" @submit.prevent="login">
          <p class="text-sm">For fraud prevention, we record your IP address and country at sign-in and during ordering for 90 days.</p>
        <p v-if="recoveryNotice" role="status">{{ recoveryNotice }}</p>
        <label>
          <span class="kc-field-label">Email address</span>
          <input v-model="email" type="email" autocomplete="email" class="w-full border px-4 py-3" required />
        </label>

        <label>
          <span class="kc-field-label">Password</span>
          <input v-model="password" type="password" autocomplete="current-password" class="w-full border px-4 py-3" required />
        </label>

        <div class="-mt-2 text-right">
          <NuxtLink
            to="/auth/forgot-password"
            class="kc-link text-sm font-semibold"
          >
            Forgot your password?
          </NuxtLink>
        </div>

        <div v-if="errorMessage" class="kc-alert kc-alert-error" role="alert">{{ errorMessage }}</div>

        <button type="submit" :disabled="loading" class="kc-btn-primary w-full min-h-[48px]">
          {{ loading ? "Signing in…" : "Sign in" }}
        </button>

        <p class="text-center text-sm text-slate-600">
          Don’t have an account?
          <NuxtLink to="/auth/signup" class="kc-link">Create one</NuxtLink>
        </p>
      </form>
    </div>
    <dialog ref="recoveryDialog" class="rounded-2xl border border-slate-200 bg-white p-6 shadow-xl w-[calc(100%-2rem)] max-w-md backdrop:bg-slate-900/50" aria-labelledby="recovery-title" @close="recoveryConfirm = false" @cancel="recoveryConfirm = false">
      <h2 id="recovery-title" class="text-xl font-bold text-slate-900">Reset your authenticator?</h2>
      <p class="mt-3 text-slate-600">Your current authenticator and all remaining recovery codes will stop working. You will need to sign in again and set up a new authenticator.</p>
      <div class="mt-6 flex flex-wrap justify-end gap-3">
        <button type="button" class="kc-btn-secondary" autofocus @click="recoveryConfirm = false">Cancel</button>
        <button type="button" class="kc-btn-primary" :disabled="loading" @click="recoverMfa">Confirm reset</button>
      </div>
    </dialog>
  </div>
</template>

<script setup lang="ts">
const vFocusCode = { mounted(input: HTMLInputElement) { input.focus() } }

useSeoMeta({ robots: "noindex, nofollow" });
definePageMeta({ layout: "auth" });
const supabase = useSupabaseClient();
const route = useRoute();
const router = useRouter();
const email = ref("");
const password = ref("");
const loading = ref(false);
const errorMessage = ref("");
const loginSuccessful = ref(false);
const mfaFactorId = ref("");
const mfaCode = ref("");
const recovering = ref(false);
const recoveryCode = ref("");
const recoveryNotice = ref("");
const recoveryConfirm = ref(false);
const recoveryDialog = ref<HTMLDialogElement | null>(null);
watch(recoveryConfirm, open => {
  const dialog = recoveryDialog.value;
  if (!dialog) return;
  if (open && !dialog.open) dialog.showModal();
  else if (!open && dialog.open) dialog.close();
});
async function recoverMfa() {
  if (loading.value || !recoveryConfirm.value || !recovering.value || !mfaFactorId.value || !/^[a-fA-F0-9]{32}$/.test(recoveryCode.value.trim())) return;
  recoveryConfirm.value = false;
  loading.value = true;
  errorMessage.value = "";
  try {
    await $fetch("/api/auth/mfa/recover", { method: "POST", body: { code: recoveryCode.value.trim() } });
    recoveryCode.value = "";
    await supabase.auth.signOut({ scope: "local" });
    mfaFactorId.value = "";
    recovering.value = false;
    recoveryNotice.value = "Authenticator reset. Sign in again and configure a new authenticator in Account Security.";
  } catch { errorMessage.value = "Recovery unsuccessful. Sign in again if your session has expired, or contact support."; }
  finally { recoveryCode.value = ""; loading.value = false; }
}
const redirectTo = computed(() => {
  const redirect = route.query.redirect;

  // Only allow local application paths. In particular, reject protocol-relative
  // URLs (//example.com) and backslash variants so a login redirect can never
  // be turned into an external redirect.
  if (
    typeof redirect !== "string" ||
    !redirect.startsWith("/") ||
    redirect.startsWith("//") ||
    redirect.includes("\\")
  ) {
    return "/";
  }

  return redirect;
});

const successRedirectMessage = computed(() =>
  redirectTo.value.startsWith("/admin")
    ? "Taking you back to Admin…"
    : "Taking you to the store…"
);
const verifyMfa = async () => {
  loading.value = true;
  errorMessage.value = "";
  try {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: mfaFactorId.value, code: mfaCode.value.trim() });
    if (error) throw error;
    mfaCode.value = "";
    loginSuccessful.value = true;
    await router.push(redirectTo.value);
  } catch {
    errorMessage.value = "Unable to verify your code. Please try again.";
  } finally {
    loading.value = false;
  }
};
const login = async () => {
  loading.value = true;
  errorMessage.value = "";
  try {
    const result = await $fetch<{ access_token: string; refresh_token: string }>("/api/auth/signin", {
      method: "POST",
      body: { email: email.value.trim(), password: password.value },
    });
    const { error } = await supabase.auth.setSession({
      access_token: result.access_token,
      refresh_token: result.refresh_token,
    });
    if (error) throw error;

    // Authentication is complete. Immediately replace the login form so the
    // customer gets clear feedback while Nuxt finishes the page transition.
    password.value = "";
    const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assuranceError) throw assuranceError;
    if (assurance.nextLevel === "aal2" && assurance.currentLevel !== "aal2") {
      const { data: factors, error: factorError } = await supabase.auth.mfa.listFactors();
      if (factorError) throw factorError;
      const factor = factors.totp.find((item) => item.status === "verified");
      if (!factor) throw new Error("No supported authenticator factor");
      mfaFactorId.value = factor.id;
      return;
    }
    loginSuccessful.value = true;
    await nextTick();
    await router.push(redirectTo.value);
  } catch (error: any) {
    loginSuccessful.value = false;

    // Keep the technical error in the browser console for troubleshooting,
    // but never expose raw API/Nuxt errors to the customer.
    console.error("LOGIN ERROR: sign-in failed");

    const status = Number(
      error?.statusCode ||
      error?.status ||
      error?.response?.status ||
      error?.data?.statusCode ||
      0
    );

    const serverMessage = String(
      error?.data?.statusMessage ||
      error?.data?.message ||
      error?.statusMessage ||
      ""
    ).toLowerCase();

    if (
      status === 401 ||
      status === 422 ||
      serverMessage.includes("incorrect") ||
      serverMessage.includes("invalid login") ||
      serverMessage.includes("invalid credentials")
    ) {
      errorMessage.value =
        "The email address or password you entered is incorrect. Please check your details and try again.";
    } else if (
      status === 429 ||
      serverMessage.includes("rate limit") ||
      serverMessage.includes("too many")
    ) {
      errorMessage.value =
        "Too many sign-in attempts. Please wait a few minutes and try again.";
    } else if (
      serverMessage.includes("email not confirmed") ||
      serverMessage.includes("email not verified")
    ) {
      errorMessage.value =
        "Please verify your email address before signing in.";
    } else if (status >= 500) {
      errorMessage.value =
        "We couldn't sign you in right now. Please try again shortly.";
    } else {
      errorMessage.value =
        "Unable to sign in. Please check your details and try again.";
    }
  } finally {
    loading.value = false;
  }
};
</script>
