// DevKC must never build against the production Supabase project.
const sandboxSupabaseUrl = "https://jwnpjwgjmufxipttjqdp.supabase.co";
const configuredSupabaseUrl = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
if (configuredSupabaseUrl !== sandboxSupabaseUrl) {
  throw new Error("DevKC requires the approved sandbox Supabase URL.");
}

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: process.env.NODE_ENV !== "production" },
  experimental: {
    // Immediately recover from stale/missing hashed chunks after a deployment.
    emitRouteChunkError: "automatic-immediate",
  },
  app: {
    head: {
      title: "Kialla Computers",
      link: [
        { rel: "icon", type: "image/x-icon", href: "/favicon.ico" },
        { rel: "icon", type: "image/png", sizes: "512x512", href: "/favicon.png" },
        { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
      ],
    },
  },
  css: ["~/assets/css/main.css"],
  modules: [
    "@nuxtjs/tailwindcss",
    "@nuxtjs/supabase",
    "@pinia/nuxt",
    "pinia-plugin-persistedstate/nuxt",
  ],
  supabase: {
    url: sandboxSupabaseUrl,
    key: process.env.SUPABASE_ANON_KEY,
    redirect: false,
  },
  pinia: {
    storesDirs: ["./stores/**"],
  },
  runtimeConfig: {
    supabaseSecretKey: "",

    stripeSecretKey: "",

    stripeWebhookSecret: "",

    // Server-only Microsoft Graph credentials. Never move these under `public`.
    microsoftTenantId: process.env.MICROSOFT_TENANT_ID,
    microsoftClientId: process.env.MICROSOFT_CLIENT_ID,
    microsoftClientSecret: "",
    microsoftSenderEmail: process.env.MICROSOFT_SENDER_EMAIL,
    microsoftSenderName: process.env.MICROSOFT_SENDER_NAME || "Kialla Computers",

    facebookPageId: process.env.FACEBOOK_PAGE_ID,
    facebookPageAccessToken: "",
    facebookGraphVersion: process.env.FACEBOOK_GRAPH_VERSION || "v24.0",

    googleMerchantId: process.env.GOOGLE_MERCHANT_ID,
    googleMerchantServiceAccountEmail: process.env.GOOGLE_MERCHANT_SERVICE_ACCOUNT_EMAIL,
    googleMerchantServiceAccountPrivateKey: "",
    googleMerchantDeveloperEmail: process.env.GOOGLE_MERCHANT_DEVELOPER_EMAIL,
    googleSearchConsoleSiteUrl: process.env.GOOGLE_SEARCH_CONSOLE_SITE_URL || "sc-domain:kiallacomputers.com.au",

    public: {
      siteUrl: process.env.NUXT_PUBLIC_SITE_URL || process.env.SITE_URL || "https://devkc.kiallacomputers.com.au",
      supabaseUrl: sandboxSupabaseUrl,
      supabaseAnonKey: process.env.SUPABASE_ANON_KEY,
    },
  },
});
