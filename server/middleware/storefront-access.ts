import { getMethod, getRequestURL, sendRedirect, setResponseHeader } from "h3";
import { getAdminSupabase } from "~~/server/utils/adminAuth";
import { getRequestUser } from "~~/server/utils/requestUser";

const publicPages = new Set([
  "/", "/search", "/shoppingcart", "/payto-return", "/account",
  "/auth/signin",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/auth/confirm",
]);

// Only storefront reads and the read-only pricing calculation bypass the sandbox gate.
const catalogueReads = new Set([
  "/api/ads", "/api/storefront/categories", "/api/products/catalogue",
  "/api/products/search", "/api/reviews/summary",
]);

const publicPosts = new Set([
  "/api/auth/signin",
  "/api/auth/forgot-password",
  "/api/stripe/webhook",
  // Server calls authenticate in the handlers with an order ticket or invoice proof.
  "/api/order-transfer",
  "/api/accounting-payto",
]);

export default defineEventHandler(async (event) => {
  const url = getRequestURL(event);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = getMethod(event);
  const isPageRequest = method === "GET" || method === "HEAD";

  if (isPageRequest && (
    publicPages.has(path) ||
    path.startsWith("/_nuxt/") ||
    path.startsWith("/images/") ||
    /^\/[\w.-]+\.(?:avif|ico|jpe?g|png|svg|webp|woff2?)$/i.test(path)
  )) return;
  if (method === "POST" && publicPosts.has(path)) return;

  setResponseHeader(event, "Cache-Control", "private, no-store");

  const invoiceToken = "[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}";
  if ((isPageRequest && new RegExp("^(?:/invoice/"+invoiceToken+"|/api/public/invoice/"+invoiceToken+"(?:/pdf)?)$", "i").test(path)) ||
      (method === "POST" && new RegExp("^/api/public/invoice/"+invoiceToken+"/checkout$", "i").test(path))) {
    setResponseHeader(event,"Referrer-Policy","no-referrer");
    setResponseHeader(event,"X-Robots-Tag","noindex, nofollow");
    return;
  }

  if (isPageRequest && (
    catalogueReads.has(path) ||
    /^\/(?:product|category)\/[a-zA-Z0-9_.~-]+$/.test(path) ||
    /^\/api\/(?:products\/\d+\/related|reviews\/\d+)$/.test(path)
  )) return;
  if (method === "POST" && path === "/api/pricing/quote") return;

  const user = await getRequestUser(event);
  const userId = user?.id || user?.sub;
  if (!userId) {
    if (isPageRequest && !path.startsWith("/api/")) {
      return sendRedirect(event, `/auth/signin?redirect=${encodeURIComponent(path + url.search)}`, 302);
    }
    throw createError({ statusCode: 401, statusMessage: "Sign in to access DevKC." });
  }

  const { data: admin, error } = await getAdminSupabase()
    .from("admin_users")
    .select("id")
    .eq("id", userId)
    .in("role", ["admin", "superadmin"])
    .maybeSingle();

  if (error) throw createError({ statusCode: 503, statusMessage: "Unable to verify DevKC access." });
  if (!admin) throw createError({ statusCode: 403, statusMessage: "This account does not have DevKC access." });
});
