<template>
  <div class="kc-page">
    <NuxtLink to="/account" class="kc-link">Back to My Account</NuxtLink>
    <h1 class="kc-title mt-4 text-3xl">Account security</h1>
    <section class="kc-panel mt-6 p-6 space-y-4">
      <h2 class="text-xl font-bold">Two-factor authentication</h2>
      <p v-if="loading">Checking your security settings…</p>
      <p v-else-if="errorMessage" role="alert">{{ errorMessage }}</p>
      <template v-else>
        <p>{{ enabled ? "Authenticator app enabled" : "Authenticator app not configured" }}</p>
        <NuxtLink v-if="!enabled" to="/auth/mfa-setup" class="kc-btn-primary inline-block">Set up authenticator</NuxtLink>
        <div v-else class="space-y-3">
          <p>Keep recovery codes somewhere safe and offline. Generating new codes invalidates all previous codes.</p>
          <button class="kc-btn-secondary" :disabled="busy" @click="confirmOpen = true">Generate recovery codes</button>
          <p v-if="codeError" role="alert">{{ codeError }}</p>
          <div v-if="codes.length" class="space-y-3">
            <p class="font-bold">Save these now. They will not be displayed again.</p>
            <pre class="whitespace-pre-wrap break-all">{{ codes.join('\n') }}</pre>
            <button class="kc-btn-secondary" @click="downloadCodes">Save recovery codes</button>
            <button class="kc-btn-secondary" @click="codes = []">Hide codes</button>
          </div>
        </div>
      </template>
    </section>
    <dialog ref="confirmDialog" class="rounded-2xl border border-slate-200 bg-white p-0 shadow-xl w-[calc(100%-2rem)] max-w-md backdrop:bg-slate-900/50" aria-labelledby="recovery-confirm-title" @close="confirmOpen = false" @cancel="confirmOpen = false">
      <div class="p-6 space-y-4">
        <h2 id="recovery-confirm-title" class="text-xl font-bold text-slate-900">Generate recovery codes?</h2>
        <p class="text-slate-600">Any previously generated recovery codes will stop working. Save your new codes somewhere safe.</p>
        <div class="flex flex-wrap justify-end gap-3">
          <button type="button" class="kc-btn-secondary" autofocus @click="confirmOpen = false">Cancel</button>
          <button type="button" class="kc-btn-primary" :disabled="busy" @click="generateCodes">Generate codes</button>
        </div>
      </div>
    </dialog>
  </div>
</template>
<script setup lang="ts">
useSeoMeta({ robots: "noindex, nofollow" });
const supabase = useSupabaseClient();
const codes = ref<string[]>([]);
const busy = ref(false);
const codeError = ref("");
const confirmOpen = ref(false);
const confirmDialog = ref<HTMLDialogElement | null>(null);
watch(confirmOpen, (open) => {
  const dialog = confirmDialog.value;
  if (!dialog) return;
  if (open && !dialog.open) dialog.showModal();
  else if (!open && dialog.open) dialog.close();
});
async function generateCodes() {
  if (busy.value || !confirmOpen.value) return;
  confirmOpen.value = false;
  busy.value = true;
  codeError.value = "";
  codes.value = [];
  try {
    const result = await $fetch<{ codes: string[] }>("/api/auth/mfa/recovery-codes", { method: "POST" });
    codes.value = result.codes;
  } catch { codeError.value = "Unable to generate codes. Sign in with your authenticator and try again."; }
  finally { busy.value = false; }
}
function downloadCodes() {
  const url = URL.createObjectURL(new Blob(["Kialla Computers recovery codes\n" + codes.value.join("\n")], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "kialla-computers-recovery-codes.txt";
  link.click();
  URL.revokeObjectURL(url);
}
onBeforeUnmount(() => { codes.value = []; });
const loading = ref(true);
const enabled = ref(false);
const errorMessage = ref("");
onMounted(async () => {
  try {
    const { data: user, error: userError } = await supabase.auth.getUser();
    if (userError || !user.user) { await navigateTo("/auth/signin?redirect=/account/security"); return; }
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error) throw error;
    enabled.value = data.totp.some(f => f.status === "verified");
  } catch { errorMessage.value = "Unable to check security settings. Please try again."; }
  finally { loading.value = false; }
});
</script>
