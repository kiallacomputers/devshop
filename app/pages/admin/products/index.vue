<template>
  <div class="admin-page">
    <div class="admin-page-inner w-full max-w-none">
      <div class="mb-8 flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <NuxtLink
            to="/admin"
            class="text-sm font-semibold text-blue-600 hover:text-blue-700 admin-page-backlink"
          >
            ← Admin Dashboard
          </NuxtLink>
          <h1 class="mt-3 text-3xl font-bold text-slate-900">Manage Products</h1>
          <p class="mt-1 text-slate-500">Add, edit and manage products in your store.</p>
        </div>

        <div class="flex flex-wrap gap-2">
          <NuxtLink to="/admin/products/supplier-sync" class="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Supplier Sync</NuxtLink>
          <NuxtLink to="/admin/products/import-leader-category" class="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Import Leader Category</NuxtLink>
          <NuxtLink to="/admin/products/import-supplier-url" class="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Import from Supplier URL</NuxtLink>
        </div>
        <NuxtLink to="/admin/products/new"
          class="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700 transition">
          <span class="text-xl leading-none">+</span> Add Product
        </NuxtLink>
      </div>

      <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-5 mb-6">
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label class="block text-sm font-semibold text-slate-700 mb-2">Search Products</label>
            <input v-model="search" type="text" placeholder="Search by product name or product code..."
              class="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20" />
          </div>

          <div>
            <label class="block text-sm font-semibold text-slate-700 mb-2">Category</label>
            <select v-model="categoryFilter"
              class="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20">
              <option value="">All Categories</option>
              <optgroup v-for="group in groupedProductCategories" :key="group.parent.id" :label="group.parent.name">
                <option v-for="category in group.children" :key="category.id" :value="String(category.id)">
                  {{ category.name }}
                </option>
              </optgroup>
            </select>
          </div>

          <div>
            <label class="block text-sm font-semibold text-slate-700 mb-2">Stock</label>
            <select v-model="stockFilter"
              class="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20">
              <option value="">All Stock</option>
              <option value="attention">Stock alerts</option>
              <option value="in-stock">Above threshold</option>
              <option value="low-stock">Low Stock</option>
              <option value="out-of-stock">Out of Stock</option>
            </select>
          </div>
        </div>

        <div class="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <p class="text-sm text-slate-500">
            Showing <span class="font-semibold text-slate-700">{{ filteredProducts.length }}</span>
            of <span class="font-semibold text-slate-700">{{ products.length }}</span> products
          </p>
          <button v-if="hasFilters" type="button"
            class="text-sm font-semibold text-blue-600 hover:text-blue-700" @click="clearFilters">
            Clear Filters
          </button>
        </div>
      </div>

      <div class="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div class="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p class="text-sm font-bold text-slate-900">Product Image Storage</p>
            <p class="mt-1 text-sm text-slate-500">Find products still using external image URLs and copy those images into the Kialla Computers Supabase products bucket.</p>
            <p v-if="imageScan" class="mt-2 text-sm font-semibold text-blue-700">{{ imageScan.products }} products · {{ imageScan.images }} external images found</p>
            <p v-if="imageMigrationResult" class="mt-2 text-sm font-semibold text-emerald-700">{{ imageMigrationResult.images_copied }} images copied · {{ imageMigrationResult.images_failed }} failed</p>
            <details v-if="imageMigrationResult?.images_failed" open class="mt-3 max-w-3xl text-left">
              <summary class="cursor-pointer text-sm font-bold text-red-700">Image copy failures — log remains until the next Copy operation</summary>
              <div class="mt-2 flex justify-end">
                <button type="button" class="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50" @click="copyImageFailureLog">{{ failureLogCopied ? 'Copied!' : 'Copy failure log' }}</button>
              </div>
              <div class="mt-2 max-h-72 overflow-auto rounded-lg border border-red-200 bg-red-50 p-3">
                <template v-for="product in imageMigrationResult.results || []" :key="product.id">
                  <div v-if="product.failures?.length" class="mb-3 last:mb-0">
                    <p class="font-bold text-slate-900">{{ product.name }}</p>
                    <div v-for="failure in product.failures" :key="failure.url" class="mt-1 text-xs text-red-700">
                      <p class="break-all">{{ failure.url }}</p>
                      <p class="font-semibold">{{ failure.error }}</p>
                    </div>
                  </div>
                </template>
              </div>
            </details>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50" :disabled="imageMigrationBusy" @click="scanExternalImages">{{imageMigrationBusy?'Working…':'Scan External Images'}}</button>
            <button type="button" class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50" :disabled="imageMigrationBusy||!imageScan?.images" @click="migrateExternalImages">Copy to Supabase</button>
          </div>
        </div>
      </div>

      <div v-if="errorMessage"
        class="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-700">
        {{ errorMessage }}
      </div>

      <div v-if="loading"
        class="bg-white rounded-xl border border-slate-200 shadow-sm p-10 text-center text-slate-500">
        Loading products...
      </div>

      <div v-else-if="filteredProducts.length === 0"
        class="bg-white rounded-xl border border-slate-200 shadow-sm p-10 text-center">
        <h2 class="text-lg font-bold text-slate-800">No products found</h2>
        <p class="mt-1 text-sm text-slate-500">Try adjusting your filters or add a new product.</p>
      </div>

      <div v-else class="admin-table-shell">
        <!-- Mobile/tablet cards avoid squeezing a 9-column admin table onto a small screen. -->
        <div class="divide-y divide-slate-100 lg:hidden">
          <template v-for="main in groupedProducts" :key="`mobile-${main.name}`">
            <div class="bg-slate-200 px-4 py-3">
              <p class="font-bold text-slate-900">{{ main.name }}</p>
              <p class="text-xs text-slate-500">{{ main.count }} {{ main.count === 1 ? "product" : "products" }}</p>
            </div>
            <template v-for="sub in main.subcategories" :key="`mobile-${main.name}-${sub.name}`">
              <div v-if="sub.name !== main.name" class="border-b border-blue-100 bg-blue-50 px-4 py-2.5">
                <p class="font-bold text-blue-800">{{ sub.name }}</p>
                <p class="text-xs text-blue-600">{{ sub.products.length }} {{ sub.products.length === 1 ? "product" : "products" }}</p>
              </div>
              <div v-for="product in sub.products" :key="`mobile-product-${product.id}`" class="bg-white p-4">
                <div class="flex gap-3">
                  <div class="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white">
                    <img loading="lazy" decoding="async" v-if="firstImage(product)" :src="firstImage(product)" :alt="product.name" class="h-full w-full object-contain p-1" />
                    <div v-else class="flex h-full w-full items-center justify-center text-[10px] text-slate-400">No image</div>
                  </div>
                  <div class="min-w-0 flex-1">
                    <p class="font-bold text-slate-900">{{ product.name }}</p>
                    <p v-if="product.product_code" class="mt-1 break-all text-xs font-semibold text-slate-500">Code: {{ product.product_code }}</p>
                    <p class="mt-1 text-xs text-slate-500">{{ product.categories?.name || "Uncategorised" }}</p>
                  </div>
                  <button type="button" class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-xl font-bold text-slate-600" @click="toggleActionsMenu(product, $event)">⋯</button>
                </div>
                <button v-if="product.has_variants || product.product_variants?.length" type="button" class="mt-3 rounded-lg border border-blue-200 px-3 py-2 text-sm font-bold text-blue-700" @click="toggleVariants(product)">{{ expandedVariants[String(product.id)] ? '▾ Hide variations' : '▸ Show variations' }}</button>
                <AdminProductVariationPanel v-if="expandedVariants[String(product.id)]" :product-id="product.id" :admin-fetch="adminFetch" @changed="loadProducts" />
                <div class="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div class="rounded-lg bg-slate-50 p-2"><p class="text-[10px] font-bold uppercase text-slate-400">Price</p><p class="font-bold text-slate-900">{{ currency(product.price) }}</p></div>
                  <div class="rounded-lg bg-slate-50 p-2"><p class="text-[10px] font-bold uppercase text-slate-400">RRP</p><p class="font-bold text-slate-900">{{ currency(calculatedProductRrp(product)) }}</p></div>
                  <div class="rounded-lg bg-slate-50 p-2"><p class="text-[10px] font-bold uppercase text-slate-400">Stock</p><p class="font-bold text-slate-900">{{ product.has_variants ? "Variants" : Number(product.stock || 0) }}</p></div>
                  <div class="rounded-lg bg-slate-50 p-2"><p class="text-[10px] font-bold uppercase text-slate-400">Status</p><p class="font-bold" :class="product.active===false?'text-slate-500':'text-emerald-700'">{{ product.active===false ? "Inactive" : "Active" }}</p></div>
                </div>
                <div class="mt-3 flex items-center gap-2 rounded-lg border border-slate-200 p-2">
                  <span class="text-xs font-bold text-slate-500">Pricing Override</span>
                  <div class="ml-auto flex items-center gap-1">
                    <input v-model="overrideDrafts[String(product.id)]" type="number" step="0.1" class="w-20 rounded-md border border-slate-300 px-2 py-1.5 text-right text-sm font-bold" :disabled="savingOverrideId===String(product.id)" @keyup.enter="savePricingOverride(product)" />
                    <span class="text-xs font-bold text-slate-400">%</span>
                    <button type="button" class="rounded-md border border-slate-300 px-2 py-1.5 text-xs font-bold" :disabled="savingOverrideId===String(product.id)||!overrideChanged(product)" @click="savePricingOverride(product)">Save</button>
                  </div>
                </div>
              </div>
            </template>
          </template>
        </div>

        <div class="hidden overflow-x-auto lg:block">
          <table class="admin-data-table admin-data-table-compact w-full table-fixed">
            <thead class="bg-slate-50 border-b border-slate-200">
              <tr>
                <th class="px-3 py-3 text-xs font-bold uppercase tracking-wide text-slate-500" style="width:31%">Product</th>
                <th class="px-3 py-3 text-xs font-bold uppercase tracking-wide text-slate-500" style="width:13%">Category</th>
                <th class="px-3 py-3 text-right text-xs font-bold uppercase tracking-wide text-slate-500" style="width:8%">Price</th>
                <th class="px-3 py-3 text-right text-xs font-bold uppercase tracking-wide text-slate-500" style="width:8%">RRP</th>
                <th class="px-3 py-3 text-center text-xs font-bold uppercase tracking-wide text-slate-500" style="width:7%">RRP %</th>
                <th class="px-3 py-3 text-center text-xs font-bold uppercase tracking-wide text-slate-500" style="width:15%">Pricing Override</th>
                <th class="px-3 py-3 text-center text-xs font-bold uppercase tracking-wide text-slate-500" style="width:6%">Stock</th>
                <th class="px-3 py-3 text-center text-xs font-bold uppercase tracking-wide text-slate-500" style="width:7%">Status</th>
                <th class="px-3 py-3 text-right text-xs font-bold uppercase tracking-wide text-slate-500" style="width:5%">Actions</th>
              </tr>
            </thead>

            <tbody>
              <template v-for="main in groupedProducts" :key="main.name">
                <tr class="admin-group-row bg-slate-200 border-y border-slate-300">
                  <td colspan="9" class="px-5 py-3">
                    <p class="font-bold text-slate-900">{{ main.name }}</p>
                    <p class="text-xs text-slate-500">
                      {{ main.count }} {{ main.count === 1 ? "product" : "products" }}
                    </p>
                  </td>
                </tr>

                <template v-for="sub in main.subcategories" :key="`${main.name}-${sub.name}`">
                  <tr v-if="sub.name !== main.name" class="bg-blue-50 border-b border-blue-100">
                    <td colspan="9" class="px-5 py-2.5 pl-10">
                      <p class="font-bold text-blue-800">{{ sub.name }}</p>
                      <p class="text-xs text-blue-600">
                        {{ sub.products.length }}
                        {{ sub.products.length === 1 ? "product" : "products" }}
                      </p>
                    </td>
                  </tr>

                  <template v-for="product in sub.products" :key="product.id">
                  <tr class="border-b border-slate-100 hover:bg-slate-50/70 transition">
                    <td class="px-3 py-3">
                      <div class="flex items-center gap-3 min-w-[320px]">
                        <div class="admin-product-thumb h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white">
                          <img loading="lazy" decoding="async" v-if="firstImage(product)" :src="firstImage(product)" :alt="product.name"
                            class="h-full w-full object-contain p-1" />
                          <div v-else class="flex h-full w-full items-center justify-center text-[10px] text-slate-400">
                            No image
                          </div>
                        </div>
                        <div class="min-w-0">
                          <p class="font-semibold leading-snug text-slate-900" :title="product.name">{{ product.name }}</p>
                          <p v-if="product.slug" class="mt-1 break-all text-xs text-slate-400">/{{ product.slug }}</p>
                          <p v-if="product.product_code" class="mt-1 text-xs font-semibold text-slate-500">Code: {{ product.product_code }}</p>
                          <button v-if="product.has_variants || product.product_variants?.length" type="button" class="mt-1 text-xs font-bold text-blue-700 hover:underline" @click="toggleVariants(product)">{{ expandedVariants[String(product.id)] ? '▾ Hide variations' : '▸ Show variations' }}</button>
                          <div class="mt-2 flex flex-wrap gap-1.5">
                            <span v-if="product.featured"
                              class="rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">Featured</span>
                            <span v-if="product.refurbished"
                              class="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Refurbished</span>
                          </div>
                        </div>
                      </div>
                    </td>

                    <td class="px-3 py-3 text-slate-600 break-words">
                      {{ product.categories?.name || "Uncategorised" }}
                    </td>
                    <td class="px-3 py-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                      {{ currency(product.price) }}
                    </td>
                    <td class="px-3 py-3 text-right font-semibold text-slate-600 break-words">
                      {{ currency(calculatedProductRrp(product)) }}
                    </td>
                    <td class="px-3 py-3 text-center font-semibold text-slate-600 break-words">
                      {{ Number(product.rrp_markup_percent || 0) }}%
                    </td>
                    <td class="px-3 py-3 text-center whitespace-nowrap">
                      <div class="inline-flex items-center gap-1.5">
                        <div class="relative w-24">
                          <input
                            v-model="overrideDrafts[String(product.id)]"
                            type="number"
                            step="0.1"
                            class="w-full rounded-lg border border-slate-300 bg-white py-2 pl-2.5 pr-7 text-right text-sm font-bold focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                            :class="Number(product.pricing_level_markup_override_percent || 0) !== 0 ? 'text-blue-700' : 'text-slate-600'"
                            :disabled="savingOverrideId === String(product.id)"
                            @keyup.enter="savePricingOverride(product)"
                          />
                          <span class="pointer-events-none absolute inset-y-0 right-2 flex items-center text-xs font-bold text-slate-400">%</span>
                        </div>
                        <button
                          type="button"
                          class="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50"
                          :disabled="savingOverrideId === String(product.id) || !overrideChanged(product)"
                          @click="savePricingOverride(product)"
                        >{{ savingOverrideId === String(product.id) ? "..." : "Save" }}</button>
                      </div>
                      <p v-if="overrideSavedId === String(product.id)" class="mt-1 text-[11px] font-bold text-emerald-600">Saved</p>
                    </td>
                    <td class="px-3 py-3 text-center">
                      <span v-if="product.has_variants" class="inline-flex justify-center rounded-full bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700">Variants</span>
                      <span v-else class="inline-flex min-w-12 justify-center rounded-full px-2.5 py-1 text-xs font-bold" :class="stockClass(product.stock, product.low_stock_level)">
                        {{ Number(product.stock || 0) }}
                      </span>
                    </td>
                    <td class="px-3 py-3 text-center">
                      <span class="inline-flex rounded-full px-2.5 py-1 text-xs font-semibold"
                        :class="product.active === false ? 'bg-slate-100 text-slate-600' : 'bg-green-100 text-green-700'">
                        {{ product.active === false ? "Inactive" : "Active" }}
                      </span>
                    </td>
                    <td class="px-3 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        class="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-xl font-bold leading-none text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                        :disabled="
                          duplicatingId === String(product.id) ||
                          deletingId === String(product.id)
                        "
                        :aria-expanded="actionsMenuProductId === String(product.id)"
                        aria-haspopup="menu"
                        :aria-label="`Actions for ${product.name}`"
                        @click="toggleActionsMenu(product, $event)"
                      >
                        <span aria-hidden="true">⋯</span>
                      </button>
                    </td>
                  </tr>
                  <tr v-if="expandedVariants[String(product.id)]" :key="`variants-${product.id}`" class="border-b border-blue-100 bg-blue-50/40">
                    <td colspan="9" class="px-4 py-3"><AdminProductVariationPanel :product-id="product.id" :admin-fetch="adminFetch" @changed="loadProducts" /></td>
                  </tr>
                  </template>
                </template>
              </template>
            </tbody>
          </table>
        </div>
        <div v-if="filteredProducts.length > displayLimit" class="flex flex-wrap items-center justify-center gap-4 border-t bg-white p-4 text-sm">
          <span>Showing {{ displayLimit }} of {{ filteredProducts.length }}</span>
          <button class="admin-btn-secondary" @click="displayLimit += 60">Show more</button>
          <button class="font-bold text-blue-700" @click="displayLimit = filteredProducts.length">Show all</button>
        </div>
      </div>

      <Teleport to="body">
        <div
          v-if="actionsMenuProduct"
          ref="actionsMenuRef"
          class="fixed z-[100] w-44 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl"
          :style="actionsMenuStyle"
          role="menu"
          @click.stop
        >
          <button
            type="button"
            class="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-semibold text-slate-700 transition hover:bg-blue-50 hover:text-blue-700"
            role="menuitem"
            @click="viewFromMenu"
          >
            <span class="w-5 text-center text-base" aria-hidden="true">◉</span>
            <span>View Product</span>
          </button>

          <button
            type="button"
            class="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-blue-700"
            role="menuitem"
            @click="editFromMenu"
          >
            <span class="w-5 text-center text-base" aria-hidden="true">✎</span>
            <span>Edit</span>
          </button>

          <button
            type="button"
            class="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-semibold text-slate-700 transition hover:bg-blue-50 hover:text-blue-700"
            role="menuitem"
            @click="shareFacebookFromMenu"
          >
            <span class="w-5 text-center text-base font-bold text-blue-700" aria-hidden="true">f</span>
            <span>Share to Facebook</span>
          </button>

          <button
            type="button"
            class="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-emerald-700 disabled:opacity-50"
            role="menuitem"
            :disabled="duplicatingId === String(actionsMenuProduct.id)"
            @click="duplicateFromMenu"
          >
            <span class="w-5 text-center text-base" aria-hidden="true">⧉</span>
            <span>{{ duplicatingId === String(actionsMenuProduct.id) ? "Duplicating..." : "Duplicate" }}</span>
          </button>

          <button
            type="button"
            class="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-semibold text-slate-700 transition hover:bg-blue-50 disabled:opacity-50"
            role="menuitem"
            :disabled="changingActiveId === String(actionsMenuProduct.id)"
            @click="changeActiveFromMenu"
          >
            <span class="w-5 text-center text-base" aria-hidden="true">{{ actionsMenuProduct.active === false ? '✓' : '○' }}</span>
            <span>{{ changingActiveId === String(actionsMenuProduct.id) ? 'Saving...' : actionsMenuProduct.active === false ? 'Activate' : 'Deactivate' }}</span>
          </button>

          <div class="my-1 border-t border-slate-100"></div>

          <button
            type="button"
            class="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
            role="menuitem"
            :disabled="deletingId === String(actionsMenuProduct.id)"
            @click="deleteFromMenu"
          >
            <span class="w-5 text-center text-base" aria-hidden="true">🗑</span>
            <span>{{ deletingId === String(actionsMenuProduct.id) ? "Deleting..." : "Delete" }}</span>
          </button>
        </div>
      </Teleport>

      <Teleport to="body">
        <div v-if="previewProduct" class="fixed inset-0 z-[200] flex items-center justify-center bg-slate-950/70 p-3 sm:p-6" role="dialog" aria-modal="true" @click.self="closeProductPreview">
          <div class="flex h-[94vh] w-full max-w-[1500px] flex-col overflow-hidden rounded-2xl border border-slate-300 bg-[#f5f8fc] shadow-2xl">
            <div class="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 py-3 sm:px-5">
              <div class="min-w-0"><p class="text-xs font-bold uppercase tracking-wider text-blue-600">Admin Product Preview</p><p class="truncate font-bold text-slate-900">{{ previewProduct.name }}</p></div>
              <button type="button" class="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-2xl text-slate-600 hover:bg-slate-100" aria-label="Close preview" @click="closeProductPreview">×</button>
            </div>
            <div class="min-h-0 flex-1 overflow-y-auto">
              <div v-if="previewLoading" class="flex h-full items-center justify-center p-10 text-slate-500">Loading product preview…</div>
              <div v-else-if="previewError" class="m-6 rounded-xl border border-red-200 bg-red-50 p-5 text-red-700">{{ previewError }}</div>
              <AdminProductPreview v-else :product="previewProduct" :category-name="previewCategoryName" />
            </div>
          </div>
        </div>
      </Teleport>
    </div>
  </div>

  <Teleport to="body">
    <div v-if="showImageMigrationConfirm" class="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-950/50 p-4" @click.self="showImageMigrationConfirm=false">
      <div class="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
        <div class="flex items-start justify-between gap-4">
          <div>
            <p class="text-xs font-black uppercase tracking-wider text-blue-600">Product Image Storage</p>
            <h2 class="mt-1 text-xl font-black text-slate-900">Copy images to Supabase?</h2>
          </div>
          <button type="button" class="flex h-9 w-9 items-center justify-center rounded-lg text-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700" @click="showImageMigrationConfirm=false">×</button>
        </div>
        <p class="mt-4 text-sm leading-6 text-slate-600">
          This will copy <strong>{{ imageScan?.images || 0 }} external images</strong> from
          <strong>{{ imageScan?.products || 0 }} products</strong> into the Kialla Computers Supabase products bucket.
        </p>
        <div class="mt-4 rounded-xl border border-blue-100 bg-blue-50 p-3 text-sm text-blue-800">
          Existing Supabase images will be kept. If an external image cannot be copied, its original URL will remain on the product.
        </div>
        <div class="mt-6 flex justify-end gap-3">
          <button type="button" class="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50" @click="showImageMigrationConfirm=false">Cancel</button>
          <button type="button" class="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700" @click="confirmImageMigration">Copy to Supabase</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
const dialog = useAppDialog();
definePageMeta({ layout: "admin", middleware: "admin" });

type Category = {
  id: string | number;
  name: string;
  parent_id?: string | number | null;
  sort_order?: number | null;
};

type Product = {
  id: string | number;
  name: string;
  slug?: string | null;
  product_code?: string | null;
  low_stock_level?: number | null;
  has_variants?: boolean;
  product_variants?: Array<{
    stock?: number | null;
    id: string | number;
    name?: string | null;
    product_code?: string | null;
    active?: boolean | null;
  }> | null;
  category_id?: string | number | null;
  price?: number | string | null;
  buy_price_ex_gst?: number | string | null;
  rrp_markup_percent?: number | string | null;
  rrp_price?: number | string | null;
  pricing_level_markup_override_percent?: number | string | null;
  stock?: number | string | null;
  active?: boolean | null;
  featured?: boolean | null;
  refurbished?: boolean | null;
  images?: string[] | string | null;
  categories?: {
    id?: string | number;
    name?: string;
    parent_id?: string | number | null;
  } | null;
};

const { adminFetch } = useAdminFetch();

const products = ref<Product[]>([]);
const categories = ref<Category[]>([]);
const loading = ref(true);
const errorMessage = ref("");
const deletingId = ref<string | null>(null);
const changingActiveId = ref<string | null>(null);
const duplicatingId = ref<string | null>(null);
const savingOverrideId = ref<string | null>(null);
const overrideSavedId = ref<string | null>(null);
const overrideDrafts = ref<Record<string,string>>({});

const actionsMenuProductId = ref<string | null>(null);
const actionsMenuProduct = ref<Product | null>(null);
const actionsMenuRef = ref<HTMLElement | null>(null);
const actionsMenuStyle = ref<Record<string, string>>({});

const previewProduct = ref<any | null>(null);
const previewLoading = ref(false);
const previewError = ref("");
const previewCategoryName = computed(() => {
  if (!previewProduct.value) return "";
  return categoryMap.value.get(String(previewProduct.value.category_id ?? ""))?.name || "";
});

const expandedVariants = ref<Record<string, boolean>>({});
const toggleVariants = (product: Product) => {
  const id = String(product.id);
  expandedVariants.value[id] = !expandedVariants.value[id];
};
const search = ref("");
const categoryFilter = ref("");
const stockFilter = ref(useRoute().query.stock === "attention" ? "attention" : "");

const categoryMap = computed(() => {
  const map = new Map<string, Category>();
  categories.value.forEach((category) => map.set(String(category.id), category));
  return map;
});

const mainCategoryFor = (category?: Category | null) => {
  if (!category) return null;
  if (!category.parent_id) return category;
  return categoryMap.value.get(String(category.parent_id)) || category;
};

const categoryLabel = (category: Category) => {
  if (!category.parent_id) return category.name;
  const parent = categoryMap.value.get(String(category.parent_id));
  return parent ? `${parent.name} → ${category.name}` : category.name;
};

const sortProductCategories = (items: Category[]) =>
  [...items].sort((a, b) => {
    const orderDifference = Number(a.sort_order || 0) - Number(b.sort_order || 0);
    if (orderDifference !== 0) return orderDifference;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });

const groupedProductCategories = computed(() => {
  const parents = sortProductCategories(
    categories.value.filter((category) => category.parent_id === null || category.parent_id === undefined || category.parent_id === ""),
  );
  return parents.map((parent) => ({
    parent,
    children: sortProductCategories(categories.value.filter((category) => String(category.parent_id ?? "") === String(parent.id))),
  })).filter((group) => group.children.length > 0);
});

const filteredProducts = computed(() => {
  const term = search.value.trim().toLowerCase();

  return products.value.filter((product) => {
    const category = categoryMap.value.get(String(product.category_id ?? ""));
    const main = mainCategoryFor(category);

    if (term) {
      const variationSearch = (product.product_variants || [])
        .flatMap((variant) => [variant.name, variant.product_code])
        .filter(Boolean);

      const text = [
        product.name,
        product.product_code,
        ...variationSearch,
      ].filter(Boolean).join(" ").toLowerCase();
      if (!text.includes(term)) return false;
    }

    if (categoryFilter.value) {
      const selected = categoryMap.value.get(String(categoryFilter.value));

      if (selected && !selected.parent_id) {
        const belongs =
          String(product.category_id) === String(selected.id) ||
          String(category?.parent_id) === String(selected.id);
        if (!belongs) return false;
      } else if (String(product.category_id) !== String(categoryFilter.value)) {
        return false;
      }
    }

    if (stockFilter.value) {
      const limit = Number(product.low_stock_level ?? 5);
      const variants = product.has_variants ? (product.product_variants || []).filter(v => v.active !== false) : [];
      const levels = variants.length ? variants.map(v => Number(v.stock || 0)) : [Number(product.stock || 0)];
      if (stockFilter.value === "attention" && (product.active === false || !levels.some(n => n <= limit))) return false;
      if (stockFilter.value === "in-stock" && !levels.some(n => n > limit)) return false;
      if (stockFilter.value === "low-stock" && !levels.some(n => n > 0 && n <= limit)) return false;
      if (stockFilter.value === "out-of-stock" && !levels.some(n => n <= 0)) return false;
    }

    return true;
  });
});

const sortedGroups = computed(() => {
  const mains = new Map<string, Map<string, Product[]>>();

  for (const product of filteredProducts.value) {
    const category = categoryMap.value.get(String(product.category_id ?? ""));

    let mainName = "Uncategorised";
    let subName = "Uncategorised";

    if (category) {
      if (category.parent_id) {
        mainName =
          categoryMap.value.get(String(category.parent_id))?.name?.trim() ||
          "Uncategorised";
        subName = category.name.trim();
      } else {
        mainName = category.name.trim();
        subName = category.name.trim();
      }
    }

    if (!mains.has(mainName)) mains.set(mainName, new Map());
    const subs = mains.get(mainName)!;
    if (!subs.has(subName)) subs.set(subName, []);
    subs.get(subName)!.push(product);
  }

  return [...mains.entries()]
    .sort(([a], [b]) => a.localeCompare(b, undefined, { sensitivity: "base" }))
    .map(([name, subs]) => {
      const subcategories = [...subs.entries()]
        .sort(([a], [b]) => a.localeCompare(b, undefined, { sensitivity: "base" }))
        .map(([subName, subProducts]) => ({
          name: subName,
          products: [...subProducts].sort((a, b) =>
            a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
          ),
        }));

      return {
        name,
        count: subcategories.reduce((total, sub) => total + sub.products.length, 0),
        subcategories,
      };
    });
});

const displayLimit = ref(60);
watch([search, categoryFilter, stockFilter], () => { displayLimit.value = 60; });
const groupedProducts = computed(() => {
  let left = displayLimit.value;
  return sortedGroups.value.flatMap(main => {
    if (!left) return [];
    const before = left;
    const subcategories = main.subcategories.flatMap(sub => {
      if (!left) return [];
      const products = sub.products.slice(0,left);
      left -= products.length;
      return [{...sub,products}];
    });
    return [{...main,subcategories,count:before-left}];
  });
});

const hasFilters = computed(() =>
  Boolean(search.value || categoryFilter.value || stockFilter.value),
);

const clearFilters = () => {
  search.value = "";
  categoryFilter.value = "";
  stockFilter.value = "";
};

const currency = (amount: number | string | null | undefined) =>
  new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
  }).format(Number(amount || 0));

const stockClass = (value: number | string | null | undefined, limit?: number | null) => {
  const stock = Number(value || 0);
  if (stock <= 0) return "bg-red-100 text-red-700";
  if (stock <= (limit ?? 5)) return "bg-amber-100 text-amber-700";
  return "bg-green-100 text-green-700";
};

const firstImage = (product: Product) => {
  if (!product.images) return "";
  if (Array.isArray(product.images)) return product.images[0] || "";

  try {
    const parsed = JSON.parse(product.images);
    return Array.isArray(parsed) ? parsed[0] || "" : product.images;
  } catch {
    return product.images;
  }
};

const calculatedProductRrp = (product: Product) => {
  const buyExGst = Number(product.buy_price_ex_gst || 0);
  const rrpMarkup = Number(product.rrp_markup_percent || 0);
  if (!Number.isFinite(buyExGst) || buyExGst <= 0) return Number(product.rrp_price || 0);
  const rrpExGst = Math.round((buyExGst * (1 + rrpMarkup / 100) + Number.EPSILON) * 100) / 100;
  const rrpIncGst = rrpExGst * 1.1;
  return rrpIncGst <= 0 ? 0 : Math.max(1, Math.round(rrpIncGst));
};

const overrideChanged = (product: Product) => {
  const draft = Number(overrideDrafts.value[String(product.id)] ?? 0);
  const saved = Number(product.pricing_level_markup_override_percent || 0);
  return Number.isFinite(draft) && Math.abs(draft - saved) > 0.000001;
};

const savePricingOverride = async (product: Product) => {
  const id = String(product.id);
  const value = Number(overrideDrafts.value[id]);
  if (!Number.isFinite(value)) {
    errorMessage.value = `Pricing override for ${product.name} must be a valid percentage.`;
    return;
  }

  savingOverrideId.value = id;
  overrideSavedId.value = null;
  errorMessage.value = "";
  try {
    const updated:any = await adminFetch(`/api/admin/products/${id}/pricing-override`, {
      method: "PATCH",
      body: { pricing_level_markup_override_percent: value },
    });
    product.pricing_level_markup_override_percent = Number(updated.pricing_level_markup_override_percent || 0);
    product.price = updated.price;
    overrideDrafts.value[id] = String(Number(updated.pricing_level_markup_override_percent || 0));
    overrideSavedId.value = id;
    window.setTimeout(() => { if (overrideSavedId.value === id) overrideSavedId.value = null; }, 1800);
  } catch (error:any) {
    console.error("PRICING OVERRIDE SAVE ERROR:", error);
    errorMessage.value =
      error?.data?.statusMessage ||
      error?.data?.message ||
      error?.statusMessage ||
      error?.message ||
      "Unable to save pricing override.";
  } finally {
    savingOverrideId.value = null;
  }
};

const loadProducts = async () => {
  loading.value = true;
  errorMessage.value = "";

  try {
    products.value = (await adminFetch<Product[]>("/api/admin/products?view=list")) || [];
    overrideDrafts.value = Object.fromEntries(products.value.map((product) => [
      String(product.id),
      String(Number(product.pricing_level_markup_override_percent || 0)),
    ]));
  } catch (error: any) {
    console.error("LOAD PRODUCTS ERROR:", error);
    errorMessage.value =
      error?.data?.statusMessage || error?.message || "Unable to load products.";
  } finally {
    loading.value = false;
  }
};

const loadCategories = async () => {
  try {
    categories.value =
      (await adminFetch<Category[]>("/api/admin/categories")) || [];
  } catch (error) {
    console.error("LOAD PRODUCT CATEGORIES ERROR:", error);
  }
};

const closeActionsMenu = () => {
  actionsMenuProductId.value = null;
  actionsMenuProduct.value = null;
};

const positionActionsMenu = (button: HTMLElement) => {
  const rect = button.getBoundingClientRect();
  const menuWidth = 176;
  const menuHeight = 250;
  const margin = 8;
  const viewportPadding = 12;
  const left = Math.max(viewportPadding, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - viewportPadding));
  const roomBelow = window.innerHeight - rect.bottom;
  const roomAbove = rect.top;
  const openUpwards = roomBelow < menuHeight + margin && roomAbove > roomBelow;
  const availableHeight = Math.max(80, openUpwards ? roomAbove - margin - viewportPadding : roomBelow - margin - viewportPadding);
  const top = openUpwards
    ? Math.max(viewportPadding, rect.top - Math.min(menuHeight, availableHeight) - margin)
    : Math.min(window.innerHeight - viewportPadding, rect.bottom + margin);
  actionsMenuStyle.value = {
    left: `${left}px`,
    top: `${top}px`,
    maxHeight: `${availableHeight}px`,
    overflowY: 'auto',
  };
};

const toggleActionsMenu = (product: Product, event: MouseEvent) => {
  event.stopPropagation();

  const productId = String(product.id);
  if (actionsMenuProductId.value === productId) {
    closeActionsMenu();
    return;
  }

  actionsMenuProductId.value = productId;
  actionsMenuProduct.value = product;
  positionActionsMenu(event.currentTarget as HTMLElement);
};

const shareFacebookFromMenu = async () => {
  if (!actionsMenuProduct.value) return;
  const product = actionsMenuProduct.value;
  closeActionsMenu();
  await navigateTo({
    path: "/admin/facebook-share",
    query: { product: String(product.id) },
  });
};

const viewFromMenu = async () => {
  const selected = actionsMenuProduct.value;
  if (!selected) return;

  closeActionsMenu();
  previewProduct.value = selected;
  previewLoading.value = true;
  previewError.value = "";
  document.body.style.overflow = "hidden";

  try {
    // Admin API only: this does NOT load /product/[slug], so storefront
    // page-view, recently-viewed and recommendation tracking are not triggered.
    previewProduct.value = await adminFetch(`/api/admin/products/${selected.id}`);
  } catch (error: any) {
    previewError.value = error?.data?.statusMessage || error?.message || "Unable to load product preview.";
  } finally {
    previewLoading.value = false;
  }
};

const closeProductPreview = () => {
  previewProduct.value = null;
  previewLoading.value = false;
  previewError.value = "";
  document.body.style.overflow = "";
};

const editFromMenu = async () => {
  const product = actionsMenuProduct.value;
  if (!product) return;
  closeActionsMenu();
  await navigateTo(`/admin/products/${product.id}`);
};

const duplicateFromMenu = async () => {
  const product = actionsMenuProduct.value;
  if (!product) return;
  closeActionsMenu();
  await duplicateProduct(product);
};

const changeActiveFromMenu = async () => {
  const product = actionsMenuProduct.value;
  if (!product) return;
  closeActionsMenu();
  const id = String(product.id);
  const nextActive = product.active === false;
  changingActiveId.value = id;
  errorMessage.value = '';
  try {
    await adminFetch(`/api/admin/products/${id}/active`, { method: 'PATCH', body: { active: nextActive } });
    products.value = products.value.map((item) => String(item.id) === id ? { ...item, active: nextActive } : item);
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage || error?.message || 'Unable to update product status.';
  } finally {
    changingActiveId.value = null;
  }
};

const deleteFromMenu = async () => {
  const product = actionsMenuProduct.value;
  if (!product) return;
  closeActionsMenu();
  await deleteProduct(product);
};

const handleActionsMenuOutside = (event: MouseEvent) => {
  if (!actionsMenuProduct.value) return;
  const target = event.target as Node | null;
  if (target && actionsMenuRef.value?.contains(target)) return;
  closeActionsMenu();
};

const handleActionsMenuKeydown = (event: KeyboardEvent) => {
  if (event.key !== "Escape") return;
  if (previewProduct.value) {
    closeProductPreview();
    return;
  }
  closeActionsMenu();
};

const duplicateProduct = async (product: Product) => {
  duplicatingId.value = String(product.id);
  errorMessage.value = "";

  try {
    const duplicated = await adminFetch<Product>(
      `/api/admin/products/${product.id}/duplicate`,
      {
        method: "POST",
      },
    );

    products.value.push(duplicated);

    await navigateTo(`/admin/products/${duplicated.id}`);
  } catch (error: any) {
    console.error("DUPLICATE PRODUCT ERROR:", error);

    errorMessage.value =
      error?.data?.statusMessage ||
      error?.message ||
      "Unable to duplicate product.";
  } finally {
    duplicatingId.value = null;
  }
};

// ========================================
// DELETE PRODUCT
// ========================================

const deleteProduct = async (product: Product) => {
  if (!await dialog.confirm(`Are you sure you want to delete "${product.name}"?`,{title:'Delete product?',confirmText:'Delete',danger:true})) return;

  deletingId.value = String(product.id);
  errorMessage.value = "";

  try {
    await adminFetch(`/api/admin/products/${product.id}`, { method: "DELETE" });
    products.value = products.value.filter(
      (item) => String(item.id) !== String(product.id),
    );
  } catch (error: any) {
    console.error("DELETE PRODUCT ERROR:", error);
    errorMessage.value =
      error?.data?.statusMessage || error?.message || "Unable to delete product.";
  } finally {
    deletingId.value = null;
  }
};

const imageMigrationBusy = ref(false);
const showImageMigrationConfirm = ref(false);
const imageScan = ref<any>(null);
const imageMigrationResult = ref<any>(null);
const failureLogCopied = ref(false);

const copyImageFailureLog = async () => {
  const lines:string[] = [];
  for (const product of imageMigrationResult.value?.results || []) {
    if (!product.failures?.length) continue;
    lines.push(`PRODUCT: ${product.name} (ID ${product.id})`);
    for (const failure of product.failures) {
      lines.push(`URL: ${failure.url}`);
      lines.push(`ERROR: ${failure.error}`);
      lines.push("");
    }
  }
  const text = lines.join("n") || "No image copy failures.";
  try {
    await navigator.clipboard.writeText(text);
    failureLogCopied.value = true;
    setTimeout(() => failureLogCopied.value = false, 2500);
  } catch {
    // Fallback for browsers where Clipboard API is unavailable.
    const el = document.createElement("textarea");
    el.value = text;
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    document.execCommand("copy");
    el.remove();
    failureLogCopied.value = true;
    setTimeout(() => failureLogCopied.value = false, 2500);
  }
};


const scanExternalImages = async () => {
  imageMigrationBusy.value = true;
  errorMessage.value = "";
  try {
    imageScan.value = await adminFetch("/api/admin/products/localise-images", { method: "POST", body: { dry_run: true } });
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage || error?.statusMessage || error?.message || "Unable to scan external product images";
  } finally { imageMigrationBusy.value = false; }
};

const migrateExternalImages = () => {
  if (!imageScan.value?.images) return;
  showImageMigrationConfirm.value = true;
};

const confirmImageMigration = async () => {
  showImageMigrationConfirm.value = false;
  imageMigrationBusy.value = true;
  errorMessage.value = "";
  try {
    imageMigrationResult.value = await adminFetch("/api/admin/products/localise-images", { method: "POST", body: {} });
    await loadProducts();
    await scanExternalImages();
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage || error?.statusMessage || error?.message || "Unable to copy external product images";
  } finally { imageMigrationBusy.value = false; }
};

onMounted(async () => {
  document.addEventListener("click", handleActionsMenuOutside);
  document.addEventListener("keydown", handleActionsMenuKeydown);
  window.addEventListener("resize", closeActionsMenu);
  window.addEventListener("scroll", closeActionsMenu, true);

  await Promise.all([loadProducts(), loadCategories()]);
});

onBeforeUnmount(() => {
  document.body.style.overflow = "";
  document.removeEventListener("click", handleActionsMenuOutside);
  document.removeEventListener("keydown", handleActionsMenuKeydown);
  window.removeEventListener("resize", closeActionsMenu);
  window.removeEventListener("scroll", closeActionsMenu, true);
});
</script>
