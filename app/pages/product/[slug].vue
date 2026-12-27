<template>
  <div class="max-w-7xl mx-auto px-3 sm:px-4 py-4 sm:py-7 md:py-9 space-y-4 sm:space-y-5">
    <nav v-if="!isAdminPreview" class="kc-breadcrumb" aria-label="Breadcrumb">
      <NuxtLink to="/">Home</NuxtLink><span class="kc-breadcrumb-sep">/</span>
      <NuxtLink to="/#categories">Categories</NuxtLink><span class="kc-breadcrumb-sep">/</span>
      <NuxtLink v-if="product?.categories?.slug" :to="`/category/${product.categories.slug}`">{{ product.categories.name }}</NuxtLink>
      <span v-if="product?.categories?.slug" class="kc-breadcrumb-sep">/</span>
      <span class="max-w-[280px] truncate text-slate-700 sm:max-w-md">{{ product?.name }}</span>
    </nav>
<div class="flex flex-col md:flex-row gap-6">
      <aside v-if="!isAdminPreview" class="w-full md:w-64 shrink-0">
        <Sidemenu />
      </aside>

      <main class="min-w-0 flex-1">
        <div class="space-y-6">
          <!-- Product hero -->
          <section class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_16px_45px_rgba(15,35,64,.08)]">
            <div class="grid grid-cols-1 lg:grid-cols-[minmax(0,1.45fr)_minmax(320px,0.85fr)]">
              <!-- Gallery -->
              <div class="min-w-0 border-b border-slate-200 lg:border-b-0 lg:border-r">
                <div class="relative bg-white">
                  <span
                    v-if="product.featured"
                    class="absolute left-4 top-4 z-20 rounded-full bg-blue-600 px-3 py-1 text-xs font-semibold text-white shadow-sm"
                  >
                    Featured
                  </span>

                  <span
                    v-if="product.refurbished"
                    class="absolute right-4 top-4 z-20 rounded-full bg-green-600 px-3 py-1 text-xs font-semibold text-white shadow-sm"
                  >
                    Refurbished
                  </span>

                  <div
                    class="flex h-[300px] w-full cursor-zoom-in items-center justify-center sm:h-[420px] lg:h-[460px]"
                    @click="openLightbox"
                  >
                    <img
                      v-if="currentImage"
                      :src="currentImage" @error="skipUnavailableImage" :ref="checkLoadedImage"
                      :alt="product.name"
                      class="h-full w-full object-contain p-4 sm:p-8 lg:p-10 transition-transform duration-300 hover:scale-[1.025]"
                    />
                    <div v-else class="text-slate-400">No Image Available</div>
                  </div>

                  <button
                    v-if="images.length > 1"
                    type="button"
                    @click.stop.prevent="previousImage"
                    class="absolute left-2 sm:left-4 top-1/2 z-30 flex h-10 w-10 sm:h-11 sm:w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-slate-700 shadow-lg transition hover:bg-white"
                    aria-label="Previous image"
                  >
                    <svg class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" /></svg>
                  </button>

                  <button
                    v-if="images.length > 1"
                    type="button"
                    @click.stop.prevent="nextImage"
                    class="absolute right-2 sm:right-4 top-1/2 z-30 flex h-10 w-10 sm:h-11 sm:w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-slate-700 shadow-lg transition hover:bg-white"
                    aria-label="Next image"
                  >
                    <svg class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" /></svg>
                  </button>

                  <div
                    v-if="images.length > 1"
                    class="absolute left-1/2 top-4 z-20 -translate-x-1/2 rounded-full bg-slate-900/70 px-3 py-1 text-xs font-semibold text-white"
                  >
                    {{ currentImageIndex + 1 }} / {{ images.length }}
                  </div>

                  <div
                    v-if="currentImage"
                    class="pointer-events-none absolute bottom-4 right-4 hidden rounded-full bg-slate-900/70 px-3 py-1.5 text-xs text-white sm:block"
                  >
                    Click image to enlarge
                  </div>
                </div>

                <div
                  v-if="images.length > 1"
                  class="flex gap-2 sm:gap-3 overflow-x-auto border-t border-slate-200 bg-white p-3 sm:p-4 snap-x"
                >
                  <button
                    v-for="(image, index) in images"
                    :key="index"
                    type="button"
                    @click="goToImage(index)"
                    class="h-16 w-16 sm:h-20 sm:w-20 shrink-0 snap-start overflow-hidden rounded-xl border-2 bg-white transition"
                    :class="index === currentImageIndex ? 'border-sky-500 ring-2 ring-sky-100' : 'border-slate-200 hover:border-slate-400'"
                  >
                    <img loading="lazy" decoding="async" :src="image" @error="skipUnavailableImage" :ref="checkLoadedImage" :alt="`${product.name} image ${index + 1}`" class="h-full w-full object-contain p-1.5" />
                  </button>
                </div>
              </div>

              <!-- Purchase panel -->
              <div class="p-5 sm:p-7 lg:p-8">
                <NuxtLink
                  :to="`/category/${product.categories.slug}`"
                  class="text-sm font-bold uppercase tracking-wide text-cyan-600 hover:text-cyan-700"
                >
                  {{ product.categories.name }}
                </NuxtLink>

                <h1 class="mt-2 text-2xl font-bold leading-tight text-slate-900 sm:text-3xl break-words">
                  {{ product.name }}
                </h1>
                <ProductRating :product-id="product.id" :slug="product.slug" show-empty class="mt-2" />

                <div class="mt-5 border-y border-slate-200 py-4">
                  <div v-if="showStorefrontRrp && effectiveOldPrice > 0 && !rrpIsCurrent" class="mb-1 text-slate-400">
                    <p class="text-[11px] font-black uppercase tracking-[.12em]">
                      RRP
                      <span class="ml-1 text-sm font-semibold normal-case tracking-normal">${{ effectiveOldPrice.toFixed(2) }}</span>
                    </p>
                  </div>
                  <p v-if="rrpIsCurrent" class="text-xs font-bold uppercase tracking-wide text-slate-500">RRP</p>
                  <div class="flex flex-wrap items-end gap-x-3 gap-y-1">
                    <span class="text-4xl font-extrabold tracking-tight text-[#2367d1]">${{ effectivePrice.toFixed(2) }}</span>
                  </div>
                  <p v-if="hasCustomerDiscount && !(showStorefrontRrp && samePrice(effectiveOldPrice,effectiveStandardPrice))" class="mt-1 text-sm text-slate-500">
                    Standard price <span class="line-through">${{ effectiveStandardPrice.toFixed(2) }}</span>
                  </p>
                  <div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span v-if="showStorefrontGst">GST inclusive</span>
                    <span v-if="pricingLevelName" class="rounded-full bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">Pricing Level: {{ pricingLevelName }}</span>
                  </div>
                </div>

                <div v-if="product.has_variants" class="mt-4">
                  <label class="mb-2 block text-sm font-bold text-slate-800">Choose option</label>
                  <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                    <button
                      v-for="variant in activeVariants"
                      :key="variant.id"
                      type="button"
                      @click="selectVariant(variant)"
                      class="rounded-lg border px-3 py-2.5 text-left text-sm transition"
                      :class="selectedVariantId === Number(variant.id) ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600' : 'border-slate-200 hover:border-slate-400'"
                    >
                      <span class="block font-bold text-slate-900">{{ variant.name }}</span>
                      <span class="mt-0.5 block text-xs text-slate-500">Code: {{ variant.product_code }}</span>
                    </button>
                  </div>
                  <p v-if="!activeVariants.length" class="mt-2 text-sm text-amber-700">No variants are currently available.</p>
                </div>

                <div v-else-if="product.product_code" class="mt-4 text-sm text-slate-500">
                  Product code: <strong class="text-slate-700">{{ product.product_code }}</strong>
                </div>

                <div class="mt-4">
                  <div
                    v-if="stockState === 'stock'"
                    class="inline-flex items-center gap-2 rounded-full bg-green-50 px-3 py-2 text-sm font-semibold text-green-700 ring-1 ring-inset ring-green-200"
                  >
                    <span class="h-2 w-2 rounded-full bg-green-500"></span>
                    {{ effectiveStock }} in stock locally
                  </div>
                  <div v-else-if="stockState === 'supplier' || stockState === 'order'" class="rounded-xl border border-sky-200 bg-sky-50 p-3">
                    <div class="flex items-center gap-2 font-bold text-sky-900">
                      <svg aria-hidden="true" class="h-5 w-5 shrink-0 text-sky-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">
                        <path d="M3 17H2V5h12v12H8m6-9h4l4 5v4h-2m-4 0h-2m0-4h8"/>
                        <circle cx="5.5" cy="17.5" r="2.5"/><circle cx="18" cy="17.5" r="2.5"/>
                      </svg>
                      {{ availabilityLabels[stockState] }}
                    </div>
                    <p class="mt-1 text-sm leading-5 text-sky-900">{{ stockState === 'supplier'
                      ? 'This item can ship directly from our supplier. For pickup, please wait for your collection notice.'
                      : 'We’ll confirm supplier stock and dispatch timing after you order. This item isn’t ready for pickup.' }}</p>
                  </div>
                  <div
                    v-else
                    class="inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 ring-1 ring-inset ring-amber-200"
                  >
                    <span class="h-2 w-2 rounded-full bg-amber-500"></span>
                    On backorder · Contact us for an ETA
                  </div>
                </div>

                <section v-if="addonGroups.length" class="mt-5 rounded-xl border border-blue-100 bg-blue-50/50 p-4">
                  <div class="flex items-center justify-between gap-3">
                    <h2 class="font-black text-[#0b1f3a]">Optional Add-ons</h2>
                    <span v-if="addonTotal > 0" class="text-sm font-black text-blue-700">+{{ formatCurrency(addonTotal) }}</span>
                  </div>
                  <div class="mt-4 space-y-4">
                    <div v-for="group in addonGroups" :key="group.id">
                      <div class="flex items-center gap-2">
                        <p class="text-sm font-black text-slate-800">{{ group.name }}</p>
                        <span v-if="group.required" class="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-black text-amber-800">Required</span>
                      </div>
                      <div class="mt-2 space-y-2">
                        <label v-for="option in group.product_addon_options" :key="option.id" class="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5 hover:border-blue-300">
                          <span class="flex items-center gap-3">
                            <input
                              :type="group.selection_type === 'single' ? 'radio' : 'checkbox'"
                              :name="`addon-${group.id}`"
                              :checked="selectedAddonIds.includes(Number(option.id))"
                              @change="toggleAddon(group, option)"
                            />
                            <span class="text-sm font-bold text-slate-700">{{ option.name }}</span>
                          </span>
                          <span class="text-sm font-black text-slate-700">{{ Number(option.price || 0) > 0 ? `+${formatCurrency(Number(option.price))}` : 'Included' }}</span>
                        </label>
                      </div>
                    </div>
                  </div>
                  <div v-if="addonTotal > 0" class="mt-4 flex items-center justify-between border-t border-blue-100 pt-3">
                    <span class="text-sm font-bold text-slate-600">Configured price</span>
                    <span class="text-lg font-black text-[#0b1f3a]">{{ formatCurrency(configuredPrice) }}</span>
                  </div>
                  <p v-if="!addonSelectionValid" class="mt-3 text-sm font-bold text-amber-700">Please choose an option from each required add-on group.</p>
                </section>

                <div v-if="!product.has_variants || activeVariants.length" class="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] lg:grid-cols-1 xl:grid-cols-[1fr_auto]">
                  <button
                    type="button"
                    @click="addCurrentToCart"
                    :disabled="!addonSelectionValid"
                    class="min-h-[50px] disabled:cursor-not-allowed disabled:opacity-50 w-full rounded-xl bg-sky-600 px-6 py-3.5 text-base font-bold text-white shadow-sm transition hover:bg-sky-700 focus:outline-none focus:ring-4 focus:ring-sky-100"
                  >
                    {{ stockState === 'backorder' ? 'Add Back Order to Cart' : 'Add to Cart' }}
                  </button>
                  <button
                    type="button"
                    class="min-h-[50px] rounded-xl border border-slate-300 bg-white px-5 py-3.5 font-bold transition hover:border-rose-300 hover:bg-rose-50"
                    :class="wishlistSaved ? 'text-rose-600' : 'text-slate-700'"
                    @click="toggleWishlist"
                  >
                    {{ wishlistSaved ? '♥ Saved' : '♡ Save' }}
                  </button>
                </div>

                <div v-if="stockState === 'backorder' && (!product.has_variants || activeVariants.length)" class="mt-4 border-t border-slate-200 pt-4">
                  <p class="text-sm text-slate-600">You can order now, or wait until stock arrives.</p>
                  <NuxtLink
                    v-if="!customerUser"
                    :to="`/auth/signin?redirect=${encodeURIComponent(route.fullPath)}`"
                    class="mt-2 inline-flex min-h-[42px] items-center justify-center rounded-lg border border-sky-300 bg-sky-50 px-4 py-2 text-sm font-bold text-sky-700 hover:bg-sky-100"
                  >
                    Sign In to Save & Notify
                  </NuxtLink>
                  <button
                    v-else
                    type="button"
                    :disabled="backInStockBusy"
                    class="mt-2 min-h-[42px] rounded-lg border border-sky-300 bg-sky-50 px-4 py-2 text-sm font-bold text-sky-700 hover:bg-sky-100 disabled:opacity-50"
                    @click="subscribeBackInStock"
                  >
                    {{ backInStockBusy ? 'Saving…' : (wishlistSaved ? 'Notify Me When In Stock' : 'Save to Wishlist & Notify Me') }}
                  </button>
                  <p v-if="backInStockMessage" class="mt-2 text-sm font-semibold" :class="backInStockError ? 'text-red-600' : 'text-green-700'">{{ backInStockMessage }}</p>
                </div>
              </div>
            </div>
          </section>

          <!-- Product description: shared renderer used by storefront + admin preview -->
          <ProductDescriptionRenderer :description="product.description" />

          <LazyProductReviews v-if="product?.id" :product-id="product.id" hydrate-on-visible />

          <section
            v-if="relatedProducts.length"
            class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
          >
            <div class="mb-5 flex flex-col gap-1 border-b border-slate-200 pb-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p class="text-xs font-bold uppercase tracking-[0.14em] text-cyan-600">Recommended for you</p>
                <h2 class="mt-1 text-xl font-bold text-slate-900">You May Also Like</h2>
              </div>
              <p class="text-sm text-slate-500">Products that work well with this item.</p>
            </div>
            <div class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <ProductCard
                v-for="item in relatedProducts"
                :key="item.id"
                :product="item"
              />
            </div>
          </section>
          <section
            v-if="recentlyViewedProducts.length"
            class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
          >
            <div class="mb-5 flex flex-col gap-1 border-b border-slate-200 pb-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p class="text-xs font-bold uppercase tracking-[0.14em] text-cyan-600">Pick up where you left off</p>
                <h2 class="mt-1 text-xl font-bold text-slate-900">Recently Viewed</h2>
              </div>
              <button
                type="button"
                class="text-sm font-semibold text-slate-500 transition hover:text-slate-800"
                @click="clearRecentlyViewed"
              >
                Clear history
              </button>
            </div>
            <div class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <ProductCard
                v-for="item in recentlyViewedProducts"
                :key="item.id"
                :product="item"
              />
            </div>
          </section>

        </div>
      </main>
    </div>
  </div>

  <!-- ========================================================= -->
  <!-- IMAGE LIGHTBOX / ZOOM -->
  <!-- ========================================================= -->

  <Teleport to="body">
    <div
      v-if="lightboxOpen"
      class="fixed inset-0 z-[9999] bg-black/90 flex items-center justify-center"
      @click="closeLightbox"
    >
      <!-- Close Button -->
      <button
        type="button"
        @click.stop="closeLightbox"
        class="absolute top-5 right-5 z-50 w-12 h-12 rounded-full bg-white/90 hover:bg-white text-gray-800 text-2xl flex items-center justify-center shadow-lg"
        aria-label="Close image"
      >
        &times;
      </button>

      <!-- Image counter -->
      <div
        v-if="images.length > 1"
        class="absolute left-1/2 top-5 z-50 -translate-x-1/2 rounded-full bg-white/90 px-3 py-1.5 text-sm font-bold text-slate-800 shadow-lg"
        @click.stop
      >
        {{ currentImageIndex + 1 }} / {{ images.length }}
      </div>

      <!-- Zoom Controls -->
      <div
        class="absolute bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-lg bg-white/90 p-2 shadow-lg sm:bottom-6"
        @click.stop
      >
        <button
          type="button"
          @click="zoomOut"
          class="w-10 h-10 rounded-lg bg-gray-100 hover:bg-gray-200 text-xl font-bold"
          aria-label="Zoom out"
        >
          −
        </button>

        <span class="min-w-[70px] text-center font-semibold">
          {{ Math.round(zoomLevel * 100) }}%
        </span>

        <button
          type="button"
          @click="zoomIn"
          class="w-10 h-10 rounded-lg bg-gray-100 hover:bg-gray-200 text-xl font-bold"
          aria-label="Zoom in"
        >
          +
        </button>

        <button
          type="button"
          @click="resetZoom"
          class="px-3 h-10 rounded-lg bg-gray-100 hover:bg-gray-200 text-sm font-semibold"
        >
          Reset
        </button>
      </div>

      <!-- Previous Lightbox Image -->
      <button
        v-if="images.length > 1"
        type="button"
        @click.stop="previousLightboxImage"
        class="absolute left-5 top-1/2 -translate-y-1/2 z-50 w-12 h-12 rounded-full bg-white/90 hover:bg-white text-gray-800 flex items-center justify-center shadow-lg"
        aria-label="Previous image"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          class="w-7 h-7"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M15 19l-7-7 7-7"
          />
        </svg>
      </button>

      <!-- Next Lightbox Image -->
      <button
        v-if="images.length > 1"
        type="button"
        @click.stop="nextLightboxImage"
        class="absolute right-5 top-1/2 -translate-y-1/2 z-50 w-12 h-12 rounded-full bg-white/90 hover:bg-white text-gray-800 flex items-center justify-center shadow-lg"
        aria-label="Next image"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          class="w-7 h-7"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M9 5l7 7-7 7"
          />
        </svg>
      </button>

      <!-- Image -->
      <div
        ref="lightboxViewportRef"
        class="flex h-[78vh] w-[92vw] touch-none items-center justify-center overflow-hidden sm:h-[82vh]"
        @click.stop
        @wheel.prevent="handleWheel"
        @pointerdown="startImagePointer"
        @pointermove="moveImagePointer"
        @pointerup="endImagePointer"
        @pointercancel="endImagePointer"
      >
        <img
          :src="currentImage" @error="skipUnavailableImage" :ref="checkLoadedImage"
          :alt="product.name"
          class="max-h-full max-w-full select-none object-contain transition-transform duration-100"
          :class="isDraggingImage ? 'cursor-grabbing' : zoomLevel > 1 ? 'cursor-grab' : 'cursor-zoom-in'"
          :style="{
            transform: `translate3d(${panX}px, ${panY}px, 0) scale(${zoomLevel})`,
            transformOrigin: 'center center',
          }"
          @click="handleImageClick"
          draggable="false"
        />
      </div>

      <div
        v-if="images.length > 1"
        class="pointer-events-none absolute bottom-[9.25rem] left-1/2 z-40 hidden -translate-x-1/2 rounded-full bg-black/45 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm sm:block"
      >
        Use ← →, mouse wheel, or swipe to change image
      </div>

      <!-- Lightbox thumbnails -->
      <div
        v-if="images.length > 1"
        class="absolute bottom-20 left-1/2 z-50 flex max-w-[88vw] -translate-x-1/2 gap-2 overflow-x-auto rounded-xl bg-black/35 p-2 backdrop-blur-sm sm:bottom-24"
        @click.stop
      >
        <button
          v-for="(image, index) in images"
          :key="`lightbox-${index}`"
          type="button"
          class="h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 bg-white transition sm:h-16 sm:w-16"
          :class="index === currentImageIndex ? 'border-sky-400 ring-2 ring-sky-300/50' : 'border-white/40 hover:border-white'"
          @click="goToLightboxImage(index)"
        >
          <img loading="lazy" decoding="async" :src="image" @error="skipUnavailableImage" :ref="checkLoadedImage" :alt="`${product.name} image ${index + 1}`" class="h-full w-full object-contain p-1" />
        </button>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { availability, availabilityLabels } from '~/utils/availability.mjs';
import { showStorefrontRrp, showStorefrontGst, samePrice } from '~/utils/storefrontPricing';
const supabase = useSupabaseClient();
const route = useRoute();
const isAdminPreview = computed(() => route.query.adminPreview === "1");

const cart = useCartStore();
const customerUser = useSupabaseUser();
const { isSaved, toggle: toggleWishlistProduct, load: loadWishlist } = useWishlist();
const wishlistSaved = computed(() => isSaved(product.value?.id));
const toggleWishlist = async () => { await toggleWishlistProduct(product.value?.id); };
const { quote, applyToProducts, pricingLevelName } = useCustomerPricing();

const quotedProductPrice = ref(null);
const quotedVariantPrices = ref({});
const selectedVariantId = ref(null);
const backInStockBusy = ref(false);
const backInStockMessage = ref("");
const backInStockError = ref(false);
async function subscribeBackInStock() {
  backInStockBusy.value = true;
  backInStockMessage.value = "";
  backInStockError.value = false;
  try {
    if (!customerUser.value) {
      await navigateTo(`/auth/signin?redirect=${encodeURIComponent(route.fullPath)}`);
      return;
    }

    if (!wishlistSaved.value) {
      await toggleWishlistProduct(product.value?.id);
      await loadWishlist(true);
    }

    const body = {
      product_id: Number(product.value?.id),
      variant_id: selectedVariant.value?.id ? Number(selectedVariant.value.id) : null,
    };
    const result = await $fetch("/api/back-in-stock", { method: "POST", body });
    backInStockMessage.value = result?.message || "Saved. We’ll only email you while this product remains in your wishlist.";
  } catch (error) {
    backInStockError.value = true;
    backInStockMessage.value = error?.data?.statusMessage || error?.message || "Unable to save your notification request.";
  } finally {
    backInStockBusy.value = false;
  }
}

watch(selectedVariantId, () => { backInStockMessage.value = ""; backInStockError.value = false; });

const activeVariants = computed(() => (product.value?.product_variants || []).filter((v) => v.active !== false));
const selectedVariant = computed(() => activeVariants.value.find((v) => Number(v.id) === Number(selectedVariantId.value)) || null);
const selectVariant = (variant) => {
  selectedVariantId.value = Number(variant.id);
  currentImageIndex.value = 0;
};

const effectivePrice = computed(() => {
  if (selectedVariant.value) {
    const quotedVariantPrice = Number(
      quotedVariantPrices.value[String(selectedVariant.value.id)],
    );
    if (Number.isFinite(quotedVariantPrice) && quotedVariantPrice > 0) {
      return quotedVariantPrice;
    }

    const variantPrice = selectedVariant.value?.price;
    const parsedVariantPrice =
      variantPrice == null || variantPrice === "" ? NaN : Number(variantPrice);
    if (Number.isFinite(parsedVariantPrice) && parsedVariantPrice > 0) {
      return parsedVariantPrice;
    }
  }

  const quotedBasePrice = Number(quotedProductPrice.value);
  if (Number.isFinite(quotedBasePrice) && quotedBasePrice > 0) {
    return quotedBasePrice;
  }

  return Number(product.value?.price ?? 0);
});
const effectiveStandardPrice = computed(() => {
  if (selectedVariant.value) {
    const variantPrice = Number(selectedVariant.value?.price);
    if (Number.isFinite(variantPrice) && variantPrice > 0) return variantPrice;
  }
  return Number(product.value?.price || 0);
});

const hasCustomerDiscount = computed(() =>
  pricingLevelName.value !== "Standard" &&
  effectivePrice.value > 0 &&
  effectiveStandardPrice.value > effectivePrice.value
);

const addonGroups = computed(() =>
  (product.value?.product_addon_groups || [])
    .filter((group:any) => group.active !== false)
    .sort((a:any,b:any) => Number(a.sort_order || 0) - Number(b.sort_order || 0))
    .map((group:any) => ({
      ...group,
      product_addon_options: (group.product_addon_options || [])
        .filter((option:any) => option.active !== false)
        .sort((a:any,b:any) => Number(a.sort_order || 0) - Number(b.sort_order || 0)),
    }))
);
const selectedAddonIds = ref<number[]>([]);
const selectedAddons = computed(() => addonGroups.value.flatMap((group:any) =>
  group.product_addon_options
    .filter((option:any) => selectedAddonIds.value.includes(Number(option.id)))
    .map((option:any) => ({ id:Number(option.id), groupId:Number(group.id), groupName:group.name, name:option.name, price:Number(option.price || 0) }))
));
const addonTotal = computed(() => selectedAddons.value.reduce((sum:number, option:any) => sum + Number(option.price || 0), 0));
const configuredPrice = computed(() => effectivePrice.value + addonTotal.value);
const addonSelectionValid = computed(() => addonGroups.value.every((group:any) =>
  !group.required || group.product_addon_options.some((option:any) => selectedAddonIds.value.includes(Number(option.id)))
));
const toggleAddon = (group:any, option:any) => {
  const id = Number(option.id);
  if (group.selection_type === "single") {
    const groupIds = new Set(group.product_addon_options.map((row:any) => Number(row.id)));
    selectedAddonIds.value = selectedAddonIds.value.filter((row:number) => !groupIds.has(row));
    selectedAddonIds.value.push(id);
    return;
  }
  selectedAddonIds.value = selectedAddonIds.value.includes(id)
    ? selectedAddonIds.value.filter((row:number) => row !== id)
    : [...selectedAddonIds.value, id];
};

const quotedRrp=ref<number|null>(null);
const effectiveOldPrice=computed(()=>product.value?.has_variants?0:Number(quotedRrp.value||0));
const rrpIsCurrent=computed(()=>showStorefrontRrp&&samePrice(effectiveOldPrice.value,effectivePrice.value));
const stockState = computed(() => availability(product.value, selectedVariant.value));
const effectiveStock = computed(() => Number(selectedVariant.value?.stock ?? product.value?.stock ?? 0));
const addCurrentToCart = () => {
  if (product.value?.has_variants && !selectedVariant.value) return;
  if (!addonSelectionValid.value) return;
  cart.addToCart({
    ...product.value,
    price: effectivePrice.value,
    stock: effectiveStock.value,
    images: images.value,
    selectedVariant: selectedVariant.value ? { id: selectedVariant.value.id, name: selectedVariant.value.name, product_code: selectedVariant.value.product_code } : null,
    selectedAddons: selectedAddons.value,
    price: configuredPrice.value,
  });
};

/*
|--------------------------------------------------------------------------
| Description Bold Text
|--------------------------------------------------------------------------
*/

/*
|--------------------------------------------------------------------------
| Load Product
|--------------------------------------------------------------------------
*/

const { data: product } = await useAsyncData(
  `product-${route.params.slug}`,
  async () => {
    const { data, error } = await supabase
      .from("products")
      .select(
        `
        id, name, slug, product_code, has_variants, brand, gtin, mpn, seo_title, seo_description, blurb, description,
        price, oldPrice, stock, leader_stock_vic,leader_stock_nsw,leader_stock_qld,leader_stock_sa,leader_stock_wa,leader_stock_updated_at, active, featured, refurbished, images, category_id,
        categories (name, slug),
        product_addon_groups (id,name,selection_type,required,sort_order,active,product_addon_options(id,name,price,sort_order,active)),
        product_variants (id, product_id, name, product_code, gtin, mpn, price, old_price, stock, active, images)
        `,
      )
      .eq("slug", route.params.slug)
      .single();

    if (error) {
      throw error;
    }

    return data;
  },
);

const runtimeConfig = useRuntimeConfig();
const productSiteUrl = computed(() => String(runtimeConfig.public.siteUrl || "https://shop.kiallacomputers.com.au").replace(/\/$/, ""));
const productCanonical = computed(() => `${productSiteUrl.value}/product/${encodeURIComponent(String(product.value?.slug || route.params.slug || ""))}`);
const productSeoTitle = computed(() => {
  const custom = String(product.value?.seo_title || "").replace(/\s+/g, " ").trim();
  return custom || `${product.value?.name || "Product"} | Kialla Computers`;
});
const productSeoDescription = computed(() => {
  const custom = String(product.value?.seo_description || "").replace(/\s+/g, " ").trim();
  if (custom) return custom.slice(0, 220);
  const text = String(product.value?.blurb || "").replace(/\s+/g, " ").trim();
  return text
    ? text.slice(0, 160)
    : `Shop ${product.value?.name || "this product"} from Kialla Computers with secure checkout and Australian delivery.`;
});
const productSeoImage = computed(() => {
  const source = product.value?.images;
  if (Array.isArray(source)) return source.find(Boolean) || undefined;
  if (typeof source === "string") {
    try {
      const parsed = JSON.parse(source);
      if (Array.isArray(parsed)) return parsed.find(Boolean) || undefined;
    } catch {}
  }
  return undefined;
});

useSeoMeta({
  title: () => productSeoTitle.value,
  description: () => productSeoDescription.value,
  ogTitle: () => productSeoTitle.value,
  ogDescription: () => productSeoDescription.value,
  ogUrl: () => productCanonical.value,
  ogType: "website",
  ogImage: () => productSeoImage.value,
  twitterTitle: () => productSeoTitle.value,
  twitterDescription: () => productSeoDescription.value,
  twitterImage: () => productSeoImage.value,
});

useHead(() => {
  if (!product.value) return { link: [{ rel: "canonical", href: productCanonical.value }] };

  const schemaVariant = selectedVariant.value;
  const schemaPrice = Number(schemaVariant?.price ?? product.value.price ?? 0);
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.value.name,
    description: productSeoDescription.value,
    sku: schemaVariant?.product_code || product.value.product_code || undefined,
    brand: product.value.brand ? { "@type": "Brand", name: product.value.brand } : undefined,
    gtin: schemaVariant?.gtin || (!product.value.has_variants ? product.value.gtin : undefined),
    mpn: schemaVariant?.mpn || (!product.value.has_variants ? product.value.mpn : undefined),
    image: productSeoImage.value ? [productSeoImage.value] : undefined,
    category: product.value.categories?.name || undefined,
    offers: {
      "@type": "Offer",
      url: productCanonical.value,
      priceCurrency: "AUD",
      price: schemaPrice.toFixed(2),
      availability: stockState.value === 'order' ? undefined : stockState.value === 'backorder' ? 'https://schema.org/BackOrder' : 'https://schema.org/InStock',
      itemCondition: product.value.refurbished
        ? "https://schema.org/RefurbishedCondition"
        : "https://schema.org/NewCondition"
    }
  };

  return {
    link: [{ rel: "canonical", href: productCanonical.value }],
    script: [
      { type: "application/ld+json", children: JSON.stringify(structuredData) },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${productSiteUrl.value}/` },
            ...(product.value.categories?.name && product.value.categories?.slug
              ? [{ "@type": "ListItem", position: 2, name: product.value.categories.name, item: `${productSiteUrl.value}/category/${encodeURIComponent(product.value.categories.slug)}` }]
              : []),
            { "@type": "ListItem", position: product.value.categories?.name ? 3 : 2, name: product.value.name, item: productCanonical.value }
          ]
        })
      }
    ]
  };
});

const { data: relatedProductRows } = await useAsyncData(
  `related-products-${route.params.slug}`,
  async () => {
    if (!product.value?.id) return [];
    return await $fetch(`/api/products/${product.value.id}/related`);
  },
);

const relatedProducts = ref(Array.isArray(relatedProductRows.value) ? relatedProductRows.value : []);
const refreshRelatedProductPrices = async () => {
  const source = Array.isArray(relatedProductRows.value) ? relatedProductRows.value : [];
  if (!source.length) {
    relatedProducts.value = [];
    return;
  }

  const rows = source.map((item) => ({
    ...item,
    product_variants: Array.isArray(item.product_variants)
      ? item.product_variants.map((variant) => ({ ...variant }))
      : [],
  }));

  if (import.meta.client) {
    await applyToProducts(rows);
  }
  relatedProducts.value = rows;
};

watch(
  [() => relatedProductRows.value, () => customerUser.value?.id],
  async () => {
    await refreshRelatedProductPrices();
  },
  { immediate: true, deep: true },
);

const RECENTLY_VIEWED_STORAGE_KEY = "kc_recently_viewed_products";
const recentlyViewedProducts = ref([]);

const readRecentlyViewedIds = () => {
  if (!import.meta.client) return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENTLY_VIEWED_STORAGE_KEY) || "[]");
    return Array.isArray(parsed)
      ? parsed.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)
      : [];
  } catch {
    return [];
  }
};

const writeRecentlyViewedIds = (ids) => {
  if (!import.meta.client) return;
  localStorage.setItem(RECENTLY_VIEWED_STORAGE_KEY, JSON.stringify(ids.slice(0, 12)));
};

const rememberCurrentProduct = () => {
  const currentId = Number(product.value?.id);
  if (!import.meta.client || !Number.isInteger(currentId) || currentId <= 0) return;
  const ids = readRecentlyViewedIds().filter((id) => id !== currentId);
  writeRecentlyViewedIds([currentId, ...ids]);
};

const refreshRecentlyViewedProducts = async () => {
  if (!import.meta.client || !product.value?.id) return;

  const currentId = Number(product.value.id);
  const ids = readRecentlyViewedIds()
    .filter((id) => id !== currentId)
    .slice(0, 4);

  if (!ids.length) {
    recentlyViewedProducts.value = [];
    return;
  }

  const { data, error } = await supabase
    .from("products")
    .select(`
      id, name, slug, blurb, product_code, has_variants,
      price, oldPrice, stock, leader_stock_vic,leader_stock_nsw,leader_stock_qld,leader_stock_sa,leader_stock_wa,leader_stock_updated_at, active, featured, refurbished, images, category_id,
      categories (id, name, slug, parent_id),
      product_variants (id, product_id, name, product_code, gtin, mpn, price, old_price, stock, active, images)
    `)
    .in("id", ids)
    .eq("active", true);

  if (error) {
    console.error("RECENTLY VIEWED LOAD ERROR:", error);
    return;
  }

  const byId = new Map((data || []).map((item) => [Number(item.id), item]));
  const rows = ids
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((item) => ({
      ...item,
      product_variants: Array.isArray(item.product_variants)
        ? item.product_variants.map((variant) => ({ ...variant }))
        : [],
    }));

  await applyToProducts(rows);
  recentlyViewedProducts.value = rows;
};

const clearRecentlyViewed = () => {
  if (import.meta.client) localStorage.removeItem(RECENTLY_VIEWED_STORAGE_KEY);
  recentlyViewedProducts.value = [];
  rememberCurrentProduct();
};

watchEffect(() => {
  if (product.value?.has_variants && selectedVariantId.value == null && activeVariants.value.length) {
    selectedVariantId.value = Number(activeVariants.value[0].id);
  }
});

const refreshCustomerPrice = async () => {
  if (!import.meta.client || !product.value?.id) return;

  try {
    const items = [
      { productId: product.value.id },
      ...(product.value.product_variants || []).map((variant) => ({
        productId: product.value.id,
        variantId: variant.id,
      })),
    ];

    const result = await quote(items);

    quotedRrp.value = Number(result?.rrps?.[String(product.value.id)]) || null;
    const basePrice = Number(result?.products?.[String(product.value.id)]);
    quotedProductPrice.value =
      Number.isFinite(basePrice) && basePrice > 0 ? basePrice : null;

    quotedVariantPrices.value = result?.variants || {};
  } catch (error) {
    console.error("CUSTOMER PRODUCT PRICE ERROR:", error);
    quotedRrp.value=null;
    quotedProductPrice.value = null;
    quotedVariantPrices.value = {};
  }
};

// Supabase restores the logged-in user on the client after hydration.
// Refresh pricing when that happens so the product page cannot get stuck
// showing the Standard price from its first anonymous render.
watch(
  [() => product.value?.id, () => customerUser.value?.id],
  async ([productId]) => {
    if (!productId || !import.meta.client) return;
    await refreshCustomerPrice();
  },
  { immediate: true },
);

onMounted(async () => {
  await Promise.all([
    refreshCustomerPrice(),
    refreshRelatedProductPrices(),
    refreshRecentlyViewedProducts(),
    loadWishlist(),
  ]);
  rememberCurrentProduct();
});

watch(
  () => customerUser.value?.id,
  async () => {
    if (!import.meta.client) return;
    await refreshRecentlyViewedProducts();
  },
);

/*
|--------------------------------------------------------------------------
| Current Image
|--------------------------------------------------------------------------
*/

const currentImageIndex = ref(0);

watch(selectedVariantId, () => { currentImageIndex.value = 0; });

/*
|--------------------------------------------------------------------------
| Convert Images Into An Array
|--------------------------------------------------------------------------
*/

const normaliseImages = (source) => {
  if (!source) return [];

  if (Array.isArray(source)) {
    return source.filter((image) => typeof image === "string" && image.trim());
  }

  if (typeof source === "string") {
    const value = source.trim();
    if (!value) return [];

    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        return parsed.filter((image) => typeof image === "string" && image.trim());
      }
      if (typeof parsed === "string" && parsed.trim()) {
        return [parsed.trim()];
      }
    } catch {
      // A plain image URL is also valid.
      return [value];
    }
  }

  return [];
};

const sourceGallery = computed(() => {
  const productImages = normaliseImages(product.value?.images);
  const variantImages = normaliseImages(selectedVariant.value?.images);
  const selectedVariantImage = variantImages[0]
    || normaliseImages(selectedVariant.value?.image_url || selectedVariant.value?.image)[0]
    || "";

  if (!selectedVariantImage) return productImages;

  return [
    selectedVariantImage,
    ...productImages.filter((image) => image !== selectedVariantImage),
  ];
});

/*
|--------------------------------------------------------------------------
| Current Image
|--------------------------------------------------------------------------
*/

const unavailableImages = ref(new Set<string>());
const images = computed(() => sourceGallery.value.filter((url: string) => !unavailableImages.value.has(url)));
// An SSR image may already have failed before hydration attached its error listener.
function checkLoadedImage(el: unknown) {
  if (el instanceof HTMLImageElement && el.complete && !el.naturalWidth && el.getAttribute('src')) {
    el.dispatchEvent(new Event('error'));
  }
}
function skipUnavailableImage(event: Event) {
  const url = (event.target as HTMLImageElement).getAttribute('src');
  if (!url || !images.value.includes(url)) return;
  const selected = images.value[currentImageIndex.value];
  unavailableImages.value.add(url);
  currentImageIndex.value = Math.max(0, images.value.indexOf(selected));
  if (!images.value.length) closeLightbox();
}
const currentImage = computed(() => {
  return images.value[currentImageIndex.value] || "";
});

const lightboxOpen = ref(false);

const zoomLevel = ref(1);
const panX = ref(0);
const panY = ref(0);
const isDraggingImage = ref(false);
const lightboxViewportRef = ref(null);

let pointerStartX = 0;
let pointerStartY = 0;
let pointerStartPanX = 0;
let pointerStartPanY = 0;
let pointerMoved = false;
let swipeStartX = 0;
let swipeStartY = 0;
let wheelNavigationLocked = false;

const resetPan = () => {
  panX.value = 0;
  panY.value = 0;
  isDraggingImage.value = false;
};

const goToImage = (index) => {
  if (!images.value.length) return;
  const total = images.value.length;
  currentImageIndex.value = ((Number(index) % total) + total) % total;
};

const previousImage = () => {
  goToImage(currentImageIndex.value - 1);
};

const nextImage = () => {
  goToImage(currentImageIndex.value + 1);
};

const openLightbox = () => {
  if (!currentImage.value) {
    return;
  }

  zoomLevel.value = 1;
  resetPan();

  lightboxOpen.value = true;

  document.body.style.overflow = "hidden";
};

const closeLightbox = () => {
  lightboxOpen.value = false;

  zoomLevel.value = 1;
  resetPan();

  document.body.style.overflow = "";
};

/*
|--------------------------------------------------------------------------
| Zoom In
|--------------------------------------------------------------------------
*/

const zoomIn = () => {
  zoomLevel.value = Math.min(zoomLevel.value + 0.25, 4);
};

/*
|--------------------------------------------------------------------------
| Zoom Out
|--------------------------------------------------------------------------
*/

const zoomOut = () => {
  zoomLevel.value = Math.max(zoomLevel.value - 0.25, 1);
  if (zoomLevel.value === 1) resetPan();
};

/*
|--------------------------------------------------------------------------
| Reset Zoom
|--------------------------------------------------------------------------
*/

const resetZoom = () => {
  zoomLevel.value = 1;
  resetPan();
};

/*
|--------------------------------------------------------------------------
| Click Image To Zoom
|--------------------------------------------------------------------------
*/

const handleImageClick = () => {
  if (pointerMoved) {
    pointerMoved = false;
    return;
  }

  if (zoomLevel.value < 4) {
    zoomIn();
  } else {
    resetZoom();
  }
};

/*
|--------------------------------------------------------------------------
| Mouse Wheel Zoom
|--------------------------------------------------------------------------
*/

const handleWheel = (event) => {
  // At normal size the mouse wheel changes images. Once zoomed,
  // the wheel controls zoom so the user can then drag/pan around.
  if (zoomLevel.value === 1 && images.value.length > 1) {
    if (wheelNavigationLocked || Math.abs(event.deltaY) < 8) return;
    wheelNavigationLocked = true;
    if (event.deltaY > 0) nextLightboxImage();
    else previousLightboxImage();
    window.setTimeout(() => {
      wheelNavigationLocked = false;
    }, 220);
    return;
  }

  if (event.deltaY < 0) zoomIn();
  else zoomOut();
};

/*
|--------------------------------------------------------------------------
| Drag / Swipe In Lightbox
|--------------------------------------------------------------------------
*/

const startImagePointer = (event) => {
  if (!lightboxOpen.value) return;

  pointerStartX = event.clientX;
  pointerStartY = event.clientY;
  swipeStartX = event.clientX;
  swipeStartY = event.clientY;
  pointerStartPanX = panX.value;
  pointerStartPanY = panY.value;
  pointerMoved = false;

  if (zoomLevel.value > 1) {
    isDraggingImage.value = true;
    event.currentTarget?.setPointerCapture?.(event.pointerId);
  }
};

const moveImagePointer = (event) => {
  const dx = event.clientX - pointerStartX;
  const dy = event.clientY - pointerStartY;

  if (Math.abs(dx) > 5 || Math.abs(dy) > 5) pointerMoved = true;

  if (!isDraggingImage.value || zoomLevel.value <= 1) return;

  panX.value = pointerStartPanX + dx;
  panY.value = pointerStartPanY + dy;
};

const endImagePointer = (event) => {
  if (isDraggingImage.value) {
    isDraggingImage.value = false;
    event.currentTarget?.releasePointerCapture?.(event.pointerId);
    return;
  }

  // At 100% zoom, a horizontal swipe changes image.
  if (zoomLevel.value === 1 && images.value.length > 1) {
    const dx = event.clientX - swipeStartX;
    const dy = event.clientY - swipeStartY;
    if (Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) nextLightboxImage();
      else previousLightboxImage();
      pointerMoved = true;
    }
  }
};

/*
|--------------------------------------------------------------------------
| Lightbox Previous Image
|--------------------------------------------------------------------------
*/

const previousLightboxImage = () => {
  previousImage();

  resetZoom();
};

/*
|--------------------------------------------------------------------------
| Lightbox Next Image
|--------------------------------------------------------------------------
*/

const nextLightboxImage = () => {
  nextImage();

  resetZoom();
};

const goToLightboxImage = (index) => {
  goToImage(index);
  resetZoom();
};

/*
|--------------------------------------------------------------------------
| Close With Escape
|--------------------------------------------------------------------------
*/

const handleEscape = (event) => {
  if (!lightboxOpen.value) return;

  if (event.key === "Escape") {
    closeLightbox();
  } else if (event.key === "ArrowLeft" && images.value.length > 1) {
    previousLightboxImage();
  } else if (event.key === "ArrowRight" && images.value.length > 1) {
    nextLightboxImage();
  }
};

onMounted(() => {
  window.addEventListener("keydown", handleEscape);
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", handleEscape);

  document.body.style.overflow = "";
});

/*
|--------------------------------------------------------------------------
| Debug
|--------------------------------------------------------------------------
*/

console.log("PRODUCT IMAGES:", product.value?.images);

console.log("NORMALISED IMAGES:", images.value);
</script>