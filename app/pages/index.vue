<template>
  <main>
    <section class="relative overflow-hidden bg-[#0b1f3a] text-white">
      <div class="absolute inset-0 opacity-30 bg-[radial-gradient(circle_at_85%_20%,rgba(39,182,214,.45),transparent_30%),radial-gradient(circle_at_10%_90%,rgba(35,103,209,.45),transparent_35%)]"></div>
      <div class="relative max-w-7xl mx-auto px-4 py-10 sm:py-14 md:py-20 grid gap-8 sm:gap-10 lg:grid-cols-[1.15fr_.85fr] lg:items-center">
        <div>
          <p class="text-cyan-300 text-xs font-black uppercase tracking-[.2em]">Kialla Computers</p>
          <h1 class="mt-3 sm:mt-4 max-w-3xl text-3xl sm:text-4xl md:text-6xl font-black tracking-tight leading-[1.03]">Computers without the hassle.</h1>
          <p class="mt-5 max-w-2xl text-base md:text-lg leading-8 text-slate-300">Quality computers, components, upgrades and practical support from a local independent business. Straightforward advice, secure checkout and Australian delivery.</p>
          <div class="mt-7 grid grid-cols-1 gap-3 sm:flex sm:flex-wrap">
            <a href="#shop" class="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-cyan-400 px-6 py-3.5 font-black text-[#0b1f3a] hover:bg-cyan-300 transition">Shop products</a>
          </div>
        </div>

        <div class="relative">
          <div class="rounded-[1.5rem] border border-white/15 bg-white/10 p-3 shadow-2xl backdrop-blur">
            <div class="hero-ad-frame relative overflow-hidden rounded-[1.1rem] bg-white">
              <NuxtLink
                v-for="(ad, index) in displayAds"
                :key="`${index}-${ad.image}`"
                :to="ad.link"
                class="hero-ad-slide absolute inset-0 block h-full w-full"
                :class="heroSlideClass(index)"
                :aria-hidden="index !== currentAd"
                :tabindex="index === currentAd ? 0 : -1"
              >
                <img
                  :src="ad.image"
                  :alt="ad.title"
                  :fetchpriority="index === 0 ? 'high' : 'low'"
                  decoding="async"
                  class="block h-full w-full object-cover"
                  draggable="false"
                />
              </NuxtLink>

              <div
                v-if="displayAds.length > 1"
                class="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full bg-slate-950/55 px-3 py-2 shadow-lg backdrop-blur-sm"
                aria-label="Advertisement slides"
              >
                <button
                  v-for="(ad, index) in displayAds"
                  :key="`ad-indicator-${index}`"
                  type="button"
                  class="h-2.5 rounded-full border border-white/80 transition-all duration-300"
                  :class="index === currentAd ? 'w-7 bg-white' : 'w-2.5 bg-white/35 hover:bg-white/75'"
                  :aria-label="`Show advertisement ${index + 1}: ${ad.title}`"
                  :aria-current="index === currentAd ? 'true' : undefined"
                  @click.prevent.stop="goToHeroAd(index)"
                />
              </div>
            </div>
          </div>
          <div class="mt-4 flex justify-end">
            <div class="rounded-xl border border-slate-200 bg-white px-4 py-3 text-[#0b1f3a] shadow-sm hidden sm:block">
              <p class="text-xs font-black uppercase tracking-wide text-cyan-600">Local support</p>
              <p class="mt-1 text-sm font-bold">Real help when you need it.</p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="border-b border-slate-200 bg-white">
      <div class="max-w-7xl mx-auto px-4 py-5 grid gap-4 sm:grid-cols-3">
        <div v-for="item in benefits" :key="item.title" class="flex items-center gap-3 sm:justify-center">
          <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600" v-html="item.icon"></div>
          <div><p class="text-sm font-black text-[#0b1f3a]">{{ item.title }}</p><p class="text-xs text-slate-500">{{ item.text }}</p></div>
        </div>
      </div>
    </section>

    <div class="max-w-7xl mx-auto px-4 py-8 sm:py-10 md:py-14">
      <section id="shop" class="relative z-30 overflow-visible grid gap-7 lg:grid-cols-[240px_1fr] items-start">
        <!-- Homepage category fly-out must stay above featured product cards/images. -->
        <aside class="relative z-[100] overflow-visible lg:sticky lg:top-28" style="z-index:100"><Sidemenu /></aside>
        <div id="featured" class="relative z-0" style="z-index:0">
          <div class="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between mb-5">
            <div><p class="kc-eyebrow">Recommended</p><h2 class="kc-title mt-1 text-2xl md:text-3xl">Featured products</h2></div>
            <p class="text-sm text-slate-500">Carefully selected products from our current range.</p>
          </div>
          <div v-if="featuredProducts?.length" class="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            <ProductCard v-for="product in featuredProducts" :key="product.id" :product="product" />
          </div>
          <div v-else class="kc-panel p-10 text-center text-slate-500">No featured products are available right now.</div>
        </div>
      </section>
    </div>
  </main>
</template>

<script setup>
const seoSiteUrl = "https://shop.kiallacomputers.com.au";

useSeoMeta({
  title: "Computers, Components & Local Computer Support",
  description: "Shop computers, components, upgrades and practical computer support from Kialla Computers. Secure checkout, Australian delivery and local service.",
  ogTitle: "Kialla Computers — Computers without the hassle",
  ogDescription: "Quality computers, components, upgrades and practical support from a local independent Australian business.",
  ogUrl: seoSiteUrl,
  twitterTitle: "Kialla Computers — Computers without the hassle",
  twitterDescription: "Computers, components, upgrades and practical computer support with Australian delivery.",
});

useHead({
  link: [{ rel: "canonical", href: seoSiteUrl }],
  script: [{
    type: "application/ld+json",
    children: JSON.stringify({
      "@context": "https://schema.org",
      "@type": "OnlineStore",
      name: "Kialla Computers",
      url: seoSiteUrl,
      description: "Computers, components, upgrades and practical computer support with Australian delivery.",
      areaServed: "AU",
      currenciesAccepted: "AUD"
    })
  }]
});

const supabase = useSupabaseClient();

const featuredRequest = useAsyncData("featured-products", async () => {
  const { data, error } = await supabase
    .from("products")
    .select(`id,name,slug,product_code,has_variants,blurb,price,oldPrice,stock,leader_stock_vic,leader_stock_nsw,leader_stock_qld,leader_stock_sa,leader_stock_wa,leader_stock_updated_at,active,featured,refurbished,images,category_id,categories(name),product_variants(id,product_id,name,product_code,price,old_price,stock,active,images)`)
    .eq("featured", true)
    .or("active.eq.true,active.is.null")
    .order("name", { ascending: true });

  if (error) throw error;

  return data || [];
});

const adsRequest = useFetch("/api/ads", { default: () => [] });
const [{ data: featuredProducts }, { data: databaseAds }] = await Promise.all([featuredRequest, adsRequest]);

const customerUser = useSupabaseUser();
const { applyToProducts } = useCustomerPricing();

const refreshFeaturedPricing = async () => {
  if (!import.meta.client || !featuredProducts.value?.length) return;

  try {
    await applyToProducts(featuredProducts.value);

    // Replace the array reference after applying quoted prices so every
    // ProductCard immediately re-renders with customer_price.
    featuredProducts.value = featuredProducts.value.map((product) => ({
      ...product,
      product_variants: Array.isArray(product.product_variants)
        ? product.product_variants.map((variant) => ({ ...variant }))
        : product.product_variants,
    }));
  } catch (error) {
    console.error("FEATURED PRODUCT PRICING ERROR:", error);
  }
};

// Supabase can restore the signed-in user after the homepage has mounted.
// Re-quote featured products whenever the authenticated user changes so a
// Family/Good Customer account cannot remain on the initial Standard price.
watch(
  [() => customerUser.value?.id, () => featuredProducts.value?.length],
  async ([, productCount]) => {
    if (!productCount || !import.meta.client) return;
    await refreshFeaturedPricing();
  },
  { immediate: true },
);


const loadads = import.meta.glob("~/assets/images/ads/*", { eager: true, import: "default" });
const fallbackAds = [
  { title: "Computer Builds", image: loadads["/assets/images/ads/computers.png"], link: "#shop" },
  { title: "Avast Antivirus", image: loadads["/assets/images/ads/avast.png"], link: "#shop" },
];

const displayAds = computed(() => {
  const rows = Array.isArray(databaseAds.value) ? databaseAds.value : [];
  if (!rows.length) return fallbackAds;
  return rows.map((ad) => ({
    title: ad.title || "Kialla Computers",
    image: ad.image_url,
    link: ad.link_url || "#shop",
  }));
});

const currentAd = ref(0);
const previousAd = ref(0);
const heroAnimating = ref(false);
let timer;
let heroAnimationTimer;

const heroSlideClass = (index) => {
  if (!heroAnimating.value) {
    return index === currentAd.value
      ? "hero-ad-current"
      : "hero-ad-hidden-right";
  }

  if (index === currentAd.value) return "hero-ad-entering";
  if (index === previousAd.value) return "hero-ad-leaving";
  return "hero-ad-hidden-right";
};

const restartHeroTimer = () => {
  if (!import.meta.client) return;
  if (timer) window.clearInterval(timer);
  timer = window.setInterval(nextHeroAd, 10000);
};

const goToHeroAd = (index) => {
  if (
    index < 0 ||
    index >= displayAds.value.length ||
    index === currentAd.value ||
    heroAnimating.value
  ) {
    return;
  }

  previousAd.value = currentAd.value;
  currentAd.value = index;
  heroAnimating.value = true;

  if (heroAnimationTimer) window.clearTimeout(heroAnimationTimer);
  heroAnimationTimer = window.setTimeout(() => {
    heroAnimating.value = false;
  }, 900);

  restartHeroTimer();
};

const nextHeroAd = () => {
  if (displayAds.value.length <= 1 || heroAnimating.value) return;

  previousAd.value = currentAd.value;
  currentAd.value = (currentAd.value + 1) % displayAds.value.length;
  heroAnimating.value = true;

  if (heroAnimationTimer) window.clearTimeout(heroAnimationTimer);
  heroAnimationTimer = window.setTimeout(() => {
    heroAnimating.value = false;
  }, 900);
};

watch(displayAds, () => {
  if (currentAd.value >= displayAds.value.length) currentAd.value = 0;
  previousAd.value = currentAd.value;
  heroAnimating.value = false;
});

onMounted(() => {
  restartHeroTimer();
});

onBeforeUnmount(() => {
  if (timer) window.clearInterval(timer);
  if (heroAnimationTimer) window.clearTimeout(heroAnimationTimer);
});

const benefits = [
  { title: "Local support", text: "Friendly, practical help", icon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s7-4.5 7-11a7 7 0 1 0-14 0c0 6.5 7 11 7 11Z"/><circle cx="12" cy="10" r="2"/></svg>' },
  { title: "Secure checkout", text: "Safe online payment", icon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 10V7a5 5 0 0 1 10 0v3"/><rect x="5" y="10" width="14" height="10" rx="2"/></svg>' },
  { title: "Australian delivery", text: "Clear freight options", icon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h11v10H3z"/><path d="M14 9h4l3 3v4h-7z"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></svg>' },
];
</script>

<style scoped>
.hero-ad-frame {
  width: 100%;
  aspect-ratio: 16 / 9;
  contain: layout paint;
}

.hero-ad-slide {
  transform: translate3d(100%, 0, 0);
  transition: transform 850ms cubic-bezier(0.22, 1, 0.36, 1);
  will-change: transform;
  backface-visibility: hidden;
}

.hero-ad-current {
  z-index: 2;
  transform: translate3d(0, 0, 0);
}

.hero-ad-entering {
  z-index: 3;
  transform: translate3d(0, 0, 0);
}

.hero-ad-leaving {
  z-index: 2;
  transform: translate3d(-100%, 0, 0);
}

.hero-ad-hidden-right {
  z-index: 1;
  transform: translate3d(100%, 0, 0);
}

@media (prefers-reduced-motion: reduce) {
  .hero-ad-slide {
    transition-duration: 1ms;
  }
}
</style>
