<template>
  <main class="mx-auto max-w-[1500px] px-4 py-6 md:px-7 md:py-7">
    <AdminSalesWorkflow />

    <div class="mt-2 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <NuxtLink to="/admin/accounting" class="text-sm font-bold text-blue-600 hover:underline">← Accounting</NuxtLink>
        <p class="mt-4 text-xs font-black uppercase tracking-[.16em] text-blue-600">Sales &amp; Invoices</p>
        <h1 class="mt-1 text-3xl font-black text-slate-950">Invoice Register</h1>
        <p class="mt-1 max-w-3xl text-slate-500">
          Manage customer invoices, review payment status and post selected historical orders into accounting.
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="primary" :disabled="creating" @click="startInvoice">+ Create Invoice</button>
        <NuxtLink to="/admin/accounting/payment-settings" class="secondary">Payment Settings</NuxtLink>
        <NuxtLink to="/admin/accounting/reminders" class="secondary">Payment reminders</NuxtLink>
        <NuxtLink to="/admin/accounting/receivables" class="secondary">Accounts Receivable</NuxtLink>
        <button type="button" class="secondary" :disabled="loading" @click="load">
          {{ loading ? 'Refreshing…' : 'Refresh' }}
        </button>
      </div>
    </div>

    <form v-if="creating" class="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" @submit.prevent="issueInvoice">
      <fieldset :disabled="issuing" class="min-w-0 space-y-4 text-sm font-semibold text-slate-700">
        <legend class="text-xl font-black text-slate-950">Create invoice</legend>
        <p class="text-slate-500">Choose Labour ($120/hr incl. GST), search by product or SKU, or enter a custom description. Direct invoices do not change stock. Prices include GST. Payment terms come from Payment Settings.</p>
        <div class="grid gap-3 md:grid-cols-3">
          <label>Use saved details
            <select class="input" v-model="customerIndex" @change="fillCustomer">
              <option :value="-1">Enter details manually</option>
              <option v-for="(c,index) in customers" :key="c.id" :value="index">{{ c.company_name || c.full_name }} · {{ c.email }}</option>
            </select>
          </label>
          <label>Customer or business<input class="input" v-model.trim="billName" required maxlength="160"></label>
          <label>Email<input class="input" type="email" v-model.trim="billEmail" required maxlength="254"></label>
        </div>
        <div v-for="(line,index) in billLines" :key="line.key" class="grid grid-cols-2 items-end gap-3 rounded-xl bg-slate-50 p-3 md:grid-cols-[1fr_6rem_9rem_8rem_auto]">
          <div v-if="!line.labour" class="relative col-span-2 min-w-0 md:col-span-1">
            <label :for="'desc-'+line.key">Description</label>
            <input :id="'desc-'+line.key" class="input" :value="line.description" required maxlength="250"
              placeholder="Labour, product, SKU or description" autocomplete="off"
              role="combobox" aria-autocomplete="list" :aria-expanded="picker===line.key && matches.length>0"
              :aria-controls="picker===line.key ? 'results-'+line.key : undefined"
              :aria-activedescendant="picker===line.key && activeMatch>=0 ? 'match-'+line.key+'-'+activeMatch : undefined"
              @input="describeLine(line,$event)" @focus="searchProducts(line)" @blur="closeMatches(line.key)"
              @keydown="navigateMatches(line,$event)">
            <div v-if="picker===line.key" class="absolute inset-x-0 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl" @mousedown.prevent>
              <p v-if="productNotice" role="status" class="p-3 text-slate-500">{{ productNotice }}</p>
              <div role="listbox" aria-label="Labour and products" :id="'results-'+line.key">
                <div v-for="(p,n) in matches" :key="p.id" role="option" :aria-selected="activeMatch===n"
                  :id="'match-'+line.key+'-'+n" @click="chooseProduct(line,p)"
                  class="flex cursor-pointer items-center justify-between gap-2 border-b border-slate-100 p-3 hover:bg-blue-50"
                  :class="{'bg-blue-100':activeMatch===n}">
                  <span class="min-w-0 break-words">{{ p.name }}<span class="block text-xs font-normal text-slate-500">{{ p.labour ? 'Per hour incl. GST' : (p.product_code || '') + ' · Local stock ' + (p.stock ?? 0) }}</span></span>
                  <strong class="shrink-0 text-blue-700">{{ money(p.price) }}</strong>
                </div>
              </div>
            </div>
          </div>
          <div v-else class="col-span-2 min-w-0 md:col-span-1">
            <div class="flex justify-between gap-2">
              <label :for="'notes-'+line.key">Labour · Work performed</label>
              <button v-if="!line.notes" type="button" class="text-sm text-blue-700" @click="Object.assign(line,blankLine())">Change item</button>
            </div>
            <textarea :id="'notes-'+line.key" v-model="line.notes" class="input w-full resize-y" rows="4" maxlength="1000"
              style="min-height:7rem" placeholder="Describe the work for the customer. Press Enter for a new line."></textarea>
            <small class="text-slate-500">Shown on the invoice · {{ line.notes.length }}/1000</small>
          </div>
          <label>{{ line.labour ? 'Hours' : 'Qty' }}<input class="input" type="number" required :min="line.labour ? 0.01 : 1" max="9999" :step="line.labour ? 0.01 : 1" v-model.number="line.qty"></label>
          <label>{{ line.labour ? 'Rate ($/hr inc.)' : 'Unit price ($)' }}<input :readonly="line.labour" class="input" type="number" required min="0.01" max="999999.99" step="0.01" placeholder="0.00" v-model="line.price"></label>
          <strong class="py-3 md:text-right">{{ money(lineCents(line)/100) }}</strong>
          <button type="button" class="py-3 text-red-700 disabled:opacity-40" :disabled="billLines.length===1" @click="billLines.splice(index,1)">Remove</button>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <button class="secondary" type="button" :disabled="billLines.length>=50" @click="billLines.push(blankLine())">+ Add item</button>
          <div class="text-right">Includes {{ money(billGST/100) }} GST <strong class="ml-3 text-xl text-slate-950">Total {{ money(billTotal/100) }}</strong></div>
        </div>
        <p v-if="billError" role="alert" class="text-red-700">{{ billError }}</p>
        <div class="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
          <span class="mr-auto text-slate-500">Issue now and review before sending.</span>
          <button type="button" class="secondary" @click="creating=false">Cancel</button>
          <button type="submit" class="primary">{{ issuing ? 'Issuing…' : 'Issue Invoice' }}</button>
        </div>
      </fieldset>
    </form>

    <div
      v-if="msg"
      class="mt-5 rounded-xl border px-4 py-3 text-sm font-semibold"
      :class="msgType === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'"
    >
      {{ msg }}
    </div>

    <section class="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      <button type="button" class="stat text-left" @click="filter = 'all'">
        <span>Total Invoices</span><strong>{{ invoices.length }}</strong><small>{{ money(invoiceTotal) }} invoiced</small>
      </button>
      <button type="button" class="stat text-left" @click="filter = 'unpaid'">
        <span>Unpaid</span><strong>{{ unpaidInvoices.length }}</strong><small>{{ money(unpaidTotal) }} outstanding</small>
      </button>
      <button type="button" class="stat text-left" @click="filter = 'part_paid'">
        <span>Part Paid</span><strong>{{ partPaidInvoices.length }}</strong><small>{{ money(partPaidTotal) }} remaining</small>
      </button>
      <button type="button" class="stat text-left" @click="filter = 'overdue'">
        <span>Overdue</span><strong :class="overdueInvoices.length ? '!text-red-700' : ''">{{ overdueInvoices.length }}</strong><small>{{ money(overdueTotal) }} overdue</small>
      </button>
      <button type="button" class="stat text-left" @click="filter = 'paid'">
        <span>Paid</span><strong>{{ paidInvoices.length }}</strong><small>{{ money(paidTotal) }} collected</small>
      </button>
    </section>

    <!-- Historical / Unposted Orders deliberately separated from the invoice register -->
    <section v-if="unposted.length" class="panel mt-5 overflow-hidden">
      <button
        type="button"
        class="flex w-full items-center justify-between gap-4 p-5 text-left"
        @click="showUnposted = !showUnposted"
      >
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <h2 class="text-lg font-black text-slate-950">Historical / Unposted Orders</h2>
            <span class="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-black text-amber-800">{{ unposted.length }}</span>
          </div>
          <p class="mt-1 text-sm text-slate-500">
            These are not accounting invoices until you explicitly post them.
          </p>
        </div>
        <span class="text-xl font-black text-slate-400">{{ showUnposted ? '−' : '+' }}</span>
      </button>

      <div v-if="showUnposted" class="border-t border-slate-200">
        <div class="border-b border-amber-200 bg-amber-50 px-5 py-3 text-sm font-semibold text-amber-800">
          Post only historical orders you want permanently included in Kialla Accounting.
        </div>
        <div class="overflow-x-auto">
          <table class="w-full min-w-[850px] text-sm">
            <thead><tr><th>Order</th><th>Date</th><th>Customer</th><th class="text-right">Total</th><th class="text-right">Action</th></tr></thead>
            <tbody>
              <tr v-for="o in unposted" :key="o.id">
                <td class="font-black text-slate-950">#{{ o.id }}</td>
                <td>{{ date(o.created_at) }}</td>
                <td><div class="font-bold">{{ o.customer_name || o.customer_email || 'Unknown Customer' }}</div><div v-if="o.customer_name && o.customer_email" class="text-xs text-slate-400">{{ o.customer_email }}</div></td>
                <td class="text-right font-black">{{ money(o.total) }}</td>
                <td class="text-right"><button type="button" class="primary !px-3 !py-1.5" :disabled="postingOrder === o.id" @click="postOrder(o)">{{ postingOrder === o.id ? 'Posting…' : 'Post to Accounting' }}</button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="panel mt-5 overflow-hidden">
      <div class="border-b border-slate-200 p-4 md:p-5">
        <div class="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <h2 class="text-xl font-black text-slate-950">Accounting Invoices</h2>
            <p class="mt-1 text-sm text-slate-500">
              {{ filteredInvoices.length }} invoice{{ filteredInvoices.length === 1 ? '' : 's' }} ·
              {{ money(filteredBalance) }} outstanding in this view
            </p>
          </div>

          <div class="grid w-full gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:w-auto">
            <label class="field xl:min-w-[175px]">
              <span>Status</span>
              <select v-model="filter" class="input">
                <option value="all">All Invoices</option>
                <option value="unpaid">Unpaid</option>
                <option value="part_paid">Part Paid</option>
                <option value="paid">Paid</option>
                <option value="overdue">Overdue</option>
              </select>
            </label>
            <label class="field xl:min-w-[160px]"><span>From</span><input v-model="dateFrom" type="date" class="input"></label>
            <label class="field xl:min-w-[160px]"><span>To</span><input v-model="dateTo" type="date" class="input"></label>
            <label class="field xl:min-w-[300px]"><span>Search</span><input v-model="search" type="search" class="input" placeholder="Invoice, customer or email…"></label>
          </div>
        </div>
        <div v-if="dateFrom || dateTo || search" class="mt-3">
          <button type="button" class="text-xs font-black text-blue-600 hover:underline" @click="clearFilters">Clear search/date filters</button>
        </div>
      </div>

      <div v-if="loading" class="p-12 text-center text-sm font-semibold text-slate-500">Loading invoice register…</div>
      <div v-else-if="!filteredInvoices.length" class="p-12 text-center">
        <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-xl">✓</div>
        <h3 class="mt-3 font-black text-slate-900">No invoices in this view</h3>
        <p class="mt-1 text-sm text-slate-500">Try changing or clearing the current filters.</p>
      </div>

      <div v-else>
        <div class="hidden overflow-x-auto lg:block">
          <table class="w-full min-w-[1150px] text-sm">
            <thead>
              <tr>
                <th>Invoice</th><th>Date</th><th>Customer</th><th>Status</th>
                <th class="text-right">Total</th><th class="text-right">Paid</th><th class="text-right">Balance</th>
                <th class="w-[110px] text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="i in filteredInvoices" :key="i.id" :class="{ 'bg-red-50/40': isOverdue(i) }">
                <td><div class="font-black text-slate-950">{{ i.invoice_number }}</div><span class="mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-bold" :class="visitStats[i.id]?'bg-emerald-100 text-emerald-800':'bg-slate-100 text-slate-500'" :title="visitStats[i.id]?'Last viewed '+activityDate(visitStats[i.id].last_seen):'Online invoice views'">{{activityError?'Views unavailable':!activityReady?'Checking views…':visitStats[i.id]?'Viewed · '+visitStats[i.id].views:'Not viewed'}}</span><div v-if="i.order_id" class="mt-0.5 text-xs font-semibold text-slate-400">Order #{{ i.order_id }}</div></td>
                <td>{{ date(i.invoice_date) }}</td>
                <td><div class="font-bold text-slate-900">{{ customerName(i) }}</div><div v-if="i.customer_email" class="mt-0.5 text-xs text-slate-400">{{ i.customer_email }}</div></td>
                <td><span class="status" :class="statusClass(i)">{{ statusLabel(i) }}</span></td>
                <td class="text-right font-semibold">{{ money(i.total) }}</td>
                <td class="text-right text-emerald-700">{{ money(i.paid_amount) }}</td>
                <td class="text-right text-base font-black">{{ money(balance(i)) }}</td>
                <td class="text-right"><button type="button" class="table-link" @click="openInvoice(i)">View</button></td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="divide-y divide-slate-200 lg:hidden">
          <article v-for="i in filteredInvoices" :key="i.id" class="p-4">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0"><h3 class="font-black text-slate-950">{{ i.invoice_number }}</h3><span class="mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-bold" :class="visitStats[i.id]?'bg-emerald-100 text-emerald-800':'bg-slate-100 text-slate-500'" :title="visitStats[i.id]?'Last viewed '+activityDate(visitStats[i.id].last_seen):'Online invoice views'">{{activityError?'Views unavailable':!activityReady?'Checking views…':visitStats[i.id]?'Viewed · '+visitStats[i.id].views:'Not viewed'}}</span><p class="mt-1 truncate text-sm font-semibold text-slate-500">{{ customerName(i) }}</p></div>
              <div class="text-right"><div class="label">Balance</div><div class="text-lg font-black">{{ money(balance(i)) }}</div></div>
            </div>
            <div class="mt-4 grid grid-cols-3 gap-3 text-sm">
              <div><div class="label">Date</div><div class="font-bold">{{ date(i.invoice_date) }}</div></div>
              <div><div class="label">Total</div><div class="font-bold">{{ money(i.total) }}</div></div>
              <div><div class="label">Status</div><span class="status mt-1" :class="statusClass(i)">{{ statusLabel(i) }}</span></div>
            </div>
            <div class="mt-4 flex justify-end"><button type="button" class="secondary !px-3 !py-1.5" @click="openInvoice(i)">View Invoice</button></div>
          </article>
        </div>
      </div>
    </section>

    <!-- Invoice detail popup -->
    <Teleport to="body">
      <div v-if="selectedInvoice" class="fixed inset-0 z-[250] flex items-center justify-center bg-slate-950/60 p-3 sm:p-6" @click.self="closeInvoice">
        <section class="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-slate-50 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="invoice-detail-title">
          <header class="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4 sm:px-6">
            <div class="min-w-0">
              <p class="text-xs font-black uppercase tracking-[.14em] text-blue-600">Accounting Invoice</p>
              <div class="mt-1 flex flex-wrap items-center gap-2">
                <h2 id="invoice-detail-title" class="text-xl font-black text-slate-950">{{ selectedInvoice.invoice_number }}</h2>
                <span class="status" :class="statusClass(selectedInvoice)">{{ statusLabel(selectedInvoice) }}</span>
              </div>
              <p class="mt-1 truncate text-sm font-semibold text-slate-500">{{ customerName(selectedInvoice) }}<span v-if="selectedInvoice.customer_email"> · {{ selectedInvoice.customer_email }}</span></p>
            </div>
            <button type="button" class="modal-close" aria-label="Close invoice" @click="closeInvoice">×</button>
          </header>

          <div class="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
            <section class="mb-4 rounded-xl border border-slate-200 p-4">
              <div class="flex flex-wrap items-center justify-between gap-2"><strong>Invoice activity</strong>
              <span class="text-xs text-slate-500">{{activityError?'Updates unavailable':activityReady?'Updates every 15 seconds':'Loading…'}}</span></div>
              <div v-if="currentVisit" class="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900" aria-live="polite">
                <strong>Viewed {{currentVisit.views}} {{currentVisit.views===1?'time':'times'}}</strong>
                <div>First viewed {{activityDate(currentVisit.first_seen)}}</div>
                <div v-if="currentVisit.views>1">Last viewed {{activityDate(currentVisit.last_seen)}}</div>
              </div>
              <p v-else-if="activityReady && !activityError" class="mt-2 text-sm text-slate-500">No online views recorded</p>
              <ol class="mt-2 max-h-44 overflow-auto text-sm">
                <li v-for="(entry,index) in activityEvents" :key="index" class="flex flex-wrap justify-between gap-1 border-b py-2">
                  <span>{{entry.label}} <strong v-if="entry.amount!=null">{{money(entry.amount)}}</strong></span>
                  <time class="text-xs text-slate-500">{{activityDate(entry.stamp)}}</time>
                </li>
              </ol>
            </section>
            <section v-if="isSuperAdmin && ['issued','paid'].includes(selectedInvoice.status)" class="mb-4 rounded-xl border bg-slate-50 p-4">
              <div class="flex items-center justify-between"><strong>Credit history</strong>
              <NuxtLink class="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white" :to="{path:'/admin/accounting/refunds',query:{invoice:selectedInvoice.invoice_number}}">{{creditRows.some(c=>!c.posted) ? 'Review pending credit' : 'Apply Credit'}}</NuxtLink></div>
              <template v-for="credit in stripeCredits" :key="credit.number">
                <StripeRefundStatus v-for="(part,idx) in credit.product_credit_parts" :key="idx" :part="part" :number="'CN-'+credit.number" :requested="credit.created_at" :posted="credit.posted_at"/>
              </template>
              <NuxtLink v-for="c in creditRows" :key="c.url" :to="c.url" class="mt-2 block text-sm font-bold text-blue-700 underline">{{c.number}} · {{c.kind}} · {{money(c.amount)}} · {{c.posted?'Posted':'Pending'}}</NuxtLink>
            </section>
            <div class="grid gap-3 sm:grid-cols-4">
              <div class="summary"><span>Invoice Total</span><strong>{{ money(selectedInvoice.total) }}</strong></div>
              <div class="summary"><span>Paid</span><strong class="!text-emerald-700">{{ money(selectedInvoice.paid_amount) }}</strong></div>
              <div class="summary"><span>Balance</span><strong :class="balance(selectedInvoice) > 0 ? '!text-blue-700' : '!text-emerald-700'">{{ money(balance(selectedInvoice)) }}</strong></div>
              <div class="summary"><span>Invoice Date</span><strong>{{ date(selectedInvoice.invoice_date) }}</strong></div>
            </div>

            <div class="mt-5 grid gap-5 xl:grid-cols-[.8fr_1.2fr]">
              <section class="detail-card">
                <h3 class="detail-title">Invoice Information</h3>
                <dl class="detail-list">
                  <div><dt>Customer</dt><dd>{{ customerName(selectedInvoice) }}</dd></div>
                  <div><dt>Email</dt><dd>{{ selectedInvoice.customer_email || '—' }}</dd></div>
                  <div><dt>Invoice Date</dt><dd>{{ date(selectedInvoice.invoice_date) }}</dd></div>
                  <div v-if="selectedInvoice.due_date"><dt>Due Date</dt><dd>{{ date(selectedInvoice.due_date) }}</dd></div>
                  <div v-if="selectedInvoice.order_id"><dt>Source Order</dt><dd>#{{ selectedInvoice.order_id }}</dd></div>
                  <div><dt>Subtotal</dt><dd>{{ money(selectedInvoice.subtotal) }}</dd></div>
                  <div><dt>GST</dt><dd>{{ money(selectedInvoice.gst_amount) }}</dd></div>
                </dl>
              </section>

              <section class="detail-card">
                <div class="flex items-center justify-between gap-3">
                  <h3 class="detail-title !mb-0">Payment History</h3>
                  <button v-if="balance(selectedInvoice) > 0" type="button" class="table-link" @click="openPayment">Record Payment</button>
                </div>
                <div v-if="historyLoading" class="py-8 text-center text-sm text-slate-500">Loading payments…</div>
                <div v-else-if="payments.length" class="mt-3 space-y-2">
                  <div v-for="pmt in payments" :key="pmt.id" class="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div class="flex justify-between gap-3"><strong>{{ money(pmt.amount) }}</strong><span class="text-xs text-slate-500">{{ date(pmt.payment_date || pmt.created_at) }}</span></div>
                    <div class="mt-1 text-xs text-slate-500">{{ pmt.payment_method || 'Payment' }} · {{ pmt.reference || 'No reference' }}<span v-if="pmt.notes"> · {{ pmt.notes }}</span></div>
                  </div>
                </div>
                <p v-else class="mt-3 text-sm text-slate-500">No payments recorded.</p>
              </section>
            </div>

            <section class="mt-5">
              <h3 class="detail-title">Invoice Lines</h3>
              <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table class="w-full min-w-[760px] text-sm">
                  <thead><tr><th>Description</th><th>SKU</th><th class="text-right">Qty</th><th class="text-right">Unit Price</th><th class="text-right">GST</th><th class="text-right">Total</th></tr></thead>
                  <tbody>
                    <tr v-for="line in selectedInvoice.accounting_invoice_lines || []" :key="line.id">
                      <td class="whitespace-pre-wrap [overflow-wrap:anywhere]">{{ line.description || '—' }}</td><td>{{ line.sku || '—' }}</td><td class="text-right">{{ line.quantity }}</td>
                      <td class="text-right">{{ money(line.unit_price) }}</td><td class="text-right">{{ money(line.gst_amount) }}</td><td class="text-right font-black">{{ money(line.line_total) }}</td>
                    </tr>
                    <tr v-if="!(selectedInvoice.accounting_invoice_lines || []).length"><td colspan="6" class="p-8 text-center text-slate-500">No invoice line detail is available.</td></tr>
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <footer class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-5 py-3 sm:px-6">
            <div class="text-sm text-slate-500">Outstanding: <strong class="text-slate-950">{{ money(balance(selectedInvoice)) }}</strong></div>
            <div v-if="['issued','paid'].includes(selectedInvoice.status)" class="flex flex-wrap items-center gap-2">
              <button type="button" class="primary" :disabled="onlineBusy || !selectedInvoice.customer_email?.trim()" @click="emailInvoice">
                {{ sendingInvoice ? 'Sending…' : 'Send Invoice' }}
              </button>
              <span role="status" class="text-sm">{{ selectedInvoice.customer_email?.trim() ? onlineMessage : 'Customer email required' }}</span>
            </div>
            <div class="flex gap-2">
              <button v-if="balance(selectedInvoice) > 0" type="button" class="primary" @click="openPayment">Record Payment</button>
              <button type="button" class="secondary" @click="closeInvoice">Close</button>
            </div>
          </footer>
        </section>
      </div>
    </Teleport>

    <!-- Payment popup -->
    <Teleport to="body">
      <div v-if="paymentOpen && selectedInvoice" class="fixed inset-0 z-[300] flex items-center justify-center bg-slate-950/70 p-3 sm:p-6" @click.self="closePayment">
        <section class="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" role="dialog" aria-modal="true">
          <header class="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
            <div>
              <p class="text-xs font-black uppercase tracking-[.14em] text-blue-600">Accounts Receivable</p>
              <h2 class="mt-1 text-xl font-black text-slate-950">Record Customer Payment</h2>
              <p class="mt-1 text-sm font-semibold text-slate-500">{{ selectedInvoice.invoice_number }} · {{ customerName(selectedInvoice) }}</p>
            </div>
            <button type="button" class="modal-close" @click="closePayment">×</button>
          </header>

          <div class="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
            <div class="grid gap-3 sm:grid-cols-3">
              <div class="summary"><span>Invoice Total</span><strong>{{ money(selectedInvoice.total) }}</strong></div>
              <div class="summary"><span>Already Paid</span><strong>{{ money(selectedInvoice.paid_amount) }}</strong></div>
              <div class="summary"><span>Outstanding</span><strong class="!text-blue-700">{{ money(balance(selectedInvoice)) }}</strong></div>
            </div>
            <div class="mt-5 grid gap-4 sm:grid-cols-2">
              <label class="field"><span>Payment Date</span><input v-model="form.payment_date" type="date" class="input"></label>
              <label class="field">
                <span>Amount</span><input v-model.number="form.amount" type="number" min="0.01" :max="balance(selectedInvoice)" step="0.01" class="input">
                <button type="button" class="mt-1 text-left text-xs font-black text-blue-600 hover:underline" @click="form.amount = balance(selectedInvoice)">Pay full balance</button>
              </label>
              <label class="field"><span>Payment Method</span><select v-model="form.payment_method" class="input"><option>Bank Transfer</option><option>EFTPOS</option><option>Cash</option><option>Stripe</option><option>Other</option></select></label>
              <label class="field"><span>Reference</span><input v-model="form.reference" class="input" placeholder="Receipt / bank reference"></label>
              <label class="field sm:col-span-2"><span>Notes</span><textarea v-model="form.notes" rows="3" class="input resize-none" placeholder="Optional internal note"></textarea></label>
            </div>
            <div class="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div class="flex justify-between gap-4"><span class="text-sm font-bold text-slate-600">Balance after payment</span><strong class="text-lg">{{ money(balanceAfterPayment) }}</strong></div>
              <p class="mt-1 text-xs text-slate-500">{{ balanceAfterPayment <= 0 ? 'This invoice will be fully paid.' : 'This invoice will remain part paid.' }}</p>
            </div>
            <div v-if="paymentError" class="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-700">{{ paymentError }}</div>
          </div>

          <footer class="flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 sm:px-6">
            <button type="button" class="secondary" :disabled="saving" @click="closePayment">Cancel</button>
            <button type="button" class="primary" :disabled="saving || !validPayment" @click="savePayment">{{ saving ? 'Posting Payment…' : `Record ${money(form.amount)} Payment` }}</button>
          </footer>
        </section>
      </div>
    </Teleport>
  </main>
</template>

<script setup lang="ts">
import { formatSalesDate } from "~~/shared/utils/formatSalesDate";

const dialog = useAppDialog()
definePageMeta({ layout: 'admin', middleware: ['admin'] })
const { adminFetch, isSuperAdmin } = useAdminFetch()

const invoices = ref<any[]>([])
const unposted = ref<any[]>([])
const loading = ref(true)
const msg = ref('')
const msgType = ref<'success' | 'error'>('success')
const filter = ref('all')
const search = ref('')
const dateFrom = ref('')
const dateTo = ref('')
const showUnposted = ref(false)
const postingOrder = ref<any>(null)

const selectedInvoice = ref<any>(null)
const onlineBusy=ref(false),sendingInvoice=ref(false),onlineMessage=ref("");
watch(()=>selectedInvoice.value?.id,()=>{onlineMessage.value=""});
const creating = ref(false), issuing = ref(false), billError = ref('')
const customers = ref<any[]>([]), customerIndex = ref(-1)
const billName = ref(''), billEmail = ref('')
let issueKey = ''
type InvoiceProduct = {labour?:boolean;id:number;name:string;product_code:string|null;price:number|string;stock:number|null}
const picker = ref(''), activeMatch = ref(-1), productNotice = ref('')
const matches = ref<InvoiceProduct[]>([])
let lookupVersion=0
let lookupTimer:ReturnType<typeof setTimeout>|undefined
type InvoiceLine = ReturnType<typeof blankLine>
function closeMatches(key:string){
  if(picker.value!==key) return
  clearTimeout(lookupTimer)
  ++lookupVersion
  picker.value=''
  activeMatch.value=-1
  matches.value=[]
}
function describeLine(line:InvoiceLine,event:Event){
  const input=event.target as HTMLInputElement
  line.description=input.value
  if(line.product){
    line.product=null
    line.price=''
  }
  searchProducts(line)
}
function searchProducts(line:InvoiceLine){
  const query=line.description.trim()
  closeMatches(picker.value)
  if(line.product || line.labour) return
  const offerLabour=['labour','labor','hourly','service'].some(word=>word.startsWith(query.toLowerCase()))
  if(!offerLabour && query.length<2) return
  picker.value=line.key
  clearTimeout(lookupTimer)
  const version=++lookupVersion
  const services:InvoiceProduct[]=offerLabour ? [{labour:true,id:-1,name:'Labour',price:120,product_code:null,stock:null}] : []
  matches.value=services
  productNotice.value=''
  if(query.length<2) return
  if(offerLabour) activeMatch.value=0
  productNotice.value='Searching…'
  lookupTimer=setTimeout(async()=>{
    try {
      const rows=await adminFetch('/api/admin/accounting/invoice-products?q='+encodeURIComponent(query)) as InvoiceProduct[]
      if(version!==lookupVersion) return
      matches.value=[...services,...rows]
      productNotice.value=''
      if(!matches.value.length) closeMatches(line.key)
    } catch {
      if(version===lookupVersion) productNotice.value='Catalogue unavailable. Try again.'
    }
  },200)
}
function navigateMatches(line:InvoiceLine,event:KeyboardEvent){
  if(event.isComposing) return
  if(event.key==='Enter') event.preventDefault()
  if(picker.value!==line.key) return
  if(event.key==='Escape'){
    event.preventDefault()
    closeMatches(line.key)
    return
  }
  const count=matches.value.length
  if(!count) return
  if(event.key==='Enter'){
    const product=matches.value[activeMatch.value]
    if(product) chooseProduct(line,product)
    else closeMatches(line.key)
  } else if(event.key==='ArrowDown'||event.key==='ArrowUp'){
    event.preventDefault()
    const idx=activeMatch.value
    activeMatch.value=event.key==='ArrowDown'?(idx+1)%count:(idx<=0?count-1:idx-1)
    document.getElementById('match-'+line.key+'-'+activeMatch.value)?.scrollIntoView({block:'nearest'})
  }
}
function chooseProduct(line:InvoiceLine,product:InvoiceProduct){
  if(product.labour){
    Object.assign(line,{product:null,labour:true,description:'Labour (hours)',price:120,qty:1})
    closeMatches(line.key)
    nextTick(()=>document.getElementById('notes-'+line.key)?.focus())
    return
  }
  line.product=product
  line.description=product.name.slice(0,250)
  line.price=Number(product.price)
  closeMatches(line.key)
}
const blankLine = () => ({key:crypto.randomUUID(),labour:false,notes:'',product:null as InvoiceProduct|null,description:'',qty:1,price:'' as string | number})
const billLines = ref<ReturnType<typeof blankLine>[]>([])
const lineCents = (l:ReturnType<typeof blankLine>) => Math.round(Math.round(Number(l.price)*100)*Number(l.qty))
const billTotal = computed(()=>billLines.value.reduce((n,l)=>n+lineCents(l),0))
const billGST = computed(()=>billLines.value.reduce((n,l)=>n+Math.round(lineCents(l)/11),0))

function fillCustomer(){
  const c=customers.value[customerIndex.value]
  billName.value=c?.company_name || c?.full_name || ''
  billEmail.value=c?.email || ''
}
async function startInvoice(){
  if(creating.value) return
  picker.value=''
  issueKey=crypto.randomUUID()
  customerIndex.value=-1
  fillCustomer()
  billLines.value=[blankLine()]
  billError.value=''
  creating.value=true
  try { customers.value=await adminFetch('/api/admin/customers') as any[] }
  catch { billError.value='Saved customers unavailable. Enter details manually.' }
}
async function issueInvoice(){
  if(issuing.value || !creating.value) return
  billError.value=''
  if(!billName.value || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(billEmail.value) ||
     billLines.value.some(l=>!l.description.trim()) || billTotal.value>999999999){
    billError.value='Check the customer, email, item descriptions and total (maximum $9,999,999.99).'
    return
  }
  issuing.value=true
  const body={key:issueKey,name:billName.value,email:billEmail.value,
    lines:billLines.value.map(l=>({product_id:l.product?.id ?? null,labour:l.labour,description:[l.description.trim(),l.notes.trim()].filter(Boolean).join('\n'),qty:Number(l.qty),cents:Math.round(Number(l.price)*100)}))}
  try {
    if(!await dialog.confirm(`Issue ${money(billTotal.value/100)} to ${body.name}? This posts the sale to accounting. No email will be sent.`,
      {title:'Issue invoice',confirmText:'Issue Invoice'})) return
    const invoice:any=await adminFetch('/api/admin/accounting/invoices',{method:'POST',body})
    creating.value=false
    clearFilters()
    invoices.value=[invoice,...invoices.value.filter(i=>i.id!==invoice.id)]
    await openInvoice(invoice)
  } catch(e:any){
    billError.value=e?.data?.statusMessage || 'Check the register before retrying. The request may have completed.'
  } finally { issuing.value=false }
}

async function emailInvoice(){
  const invoice=selectedInvoice.value
  if (!invoice?.customer_email?.trim() || onlineBusy.value) return
  const { id, customer_email: recipient } = invoice
  onlineBusy.value=true
  try {
    const confirmed = await dialog.confirm(
      `Send test invoice ${invoice.invoice_number} as a PDF with a secure online link to ${recipient}?`,
      { title: "Send Invoice", confirmText: "Send Invoice", cancelText: "Cancel" }
    )
    if (!confirmed || selectedInvoice.value?.id !== id || selectedInvoice.value?.customer_email !== recipient) return
    onlineMessage.value=""
    sendingInvoice.value=true
    const result:any=await adminFetch("/api/admin/accounting/invoices/"+id+"/email",{method:"POST"})
    if(selectedInvoice.value?.id===invoice.id){
      void updateActivity()
      onlineMessage.value=result.delivery?`Invoice sent to ${recipient}.`:"Sandbox simulation recorded. No email sent."
    }
  }catch(e:any){if(selectedInvoice.value?.id===id) onlineMessage.value=e?.data?.statusMessage||"Unable to send invoice."}
  finally{sendingInvoice.value=false;onlineBusy.value=false}
}
const payments = ref<any[]>([])
const historyLoading = ref(false)
const paymentOpen = ref(false)
const paymentError = ref('')
const saving = ref(false)
const form = reactive({
  amount: 0,
  payment_date: new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Sydney'}).format(new Date()),
  payment_method: 'Bank Transfer',
  reference: '',
  notes: '',
})

const money = (v: any) => new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' }).format(Number(v || 0))
const date = formatSalesDate
const balance = (i: any) => i.status!=='issued'?0:Math.max(0, Math.round((Number(i.total || 0) - Number(i.paid_amount || 0)) * 100) / 100)
const customerName = (i: any) => i.customer_name || i.customer_email || 'Unknown Customer'

function isOverdue(i: any) {
  if (balance(i) <= 0) return false
  if (String(i.status || '').toLowerCase() === 'overdue') return true
  if (!i.due_date) return false
  const due = new Date(`${String(i.due_date).slice(0, 10)}T00:00:00`)
  const today = new Date(`${new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Sydney'}).format(new Date())}T00:00:00`)
  return due < today
}

function statusLabel(i: any) {
  if(i.status==='void')return 'Void'
  if(i.status==='draft')return 'Draft'
  if (i.status === 'paid') return 'Paid'
  if (isOverdue(i)) return Number(i.paid_amount || 0) > 0 ? 'Part Paid · Overdue' : 'Overdue'
  if (Number(i.paid_amount || 0) > 0 || String(i.status || '').toLowerCase() === 'part_paid') return 'Part Paid'
  return 'Unpaid'
}

function statusClass(i: any) {
  if(['draft','void'].includes(i.status))return 'neutral'
  if (i.status === 'paid') return 'paid'
  if (isOverdue(i)) return 'overdue'
  if (Number(i.paid_amount || 0) > 0 || String(i.status || '').toLowerCase() === 'part_paid') return 'part'
  return 'open'
}

const paidInvoices = computed(() => invoices.value.filter((i) => i.status === 'paid'))
const partPaidInvoices = computed(() => invoices.value.filter((i) => balance(i) > 0 && Number(i.paid_amount || 0) > 0))
const overdueInvoices = computed(() => invoices.value.filter(isOverdue))
const unpaidInvoices = computed(() => invoices.value.filter((i) => balance(i) > 0 && Number(i.paid_amount || 0) <= 0))
const invoiceTotal = computed(() => invoices.value.filter(i=>['issued','paid'].includes(i.status)).reduce((n, i) => n + Number(i.total || 0), 0))
const unpaidTotal = computed(() => unpaidInvoices.value.reduce((n, i) => n + balance(i), 0))
const partPaidTotal = computed(() => partPaidInvoices.value.reduce((n, i) => n + balance(i), 0))
const overdueTotal = computed(() => overdueInvoices.value.reduce((n, i) => n + balance(i), 0))
const paidTotal = computed(() => paidInvoices.value.reduce((n, i) => n + Number(i.paid_amount || i.total || 0), 0))

const filteredInvoices = computed(() => {
  const q = search.value.trim().toLowerCase()
  return invoices.value
    .filter((i) => {
      if (filter.value === 'unpaid' && !(balance(i) > 0 && Number(i.paid_amount || 0) <= 0)) return false
      if (filter.value === 'part_paid' && !(balance(i) > 0 && Number(i.paid_amount || 0) > 0)) return false
      if (filter.value === 'paid' && !(i.status === 'paid')) return false
      if (filter.value === 'overdue' && !isOverdue(i)) return false

      const invoiceDate = String(i.invoice_date || '').slice(0, 10)
      if (dateFrom.value && invoiceDate < dateFrom.value) return false
      if (dateTo.value && invoiceDate > dateTo.value) return false

      const haystack = [i.invoice_number, i.customer_name, i.customer_email, i.order_id].filter(Boolean).join(' ').toLowerCase()
      return !q || haystack.includes(q)
    })
    .sort((a, b) => String(b.invoice_date || '').localeCompare(String(a.invoice_date || '')))
})

const filteredBalance = computed(() => filteredInvoices.value.reduce((n, i) => n + balance(i), 0))

function clearFilters() {
  search.value = ''
  dateFrom.value = ''
  dateTo.value = ''
}

const stripeCredits=ref<any[]>([])
const visitStats=ref<Record<string,any>>({}),activityEvents=ref<any[]>([])
const activityReady=ref(false),activityError=ref(false)
const currentVisit=computed(()=>visitStats.value[selectedInvoice.value?.id])
const activityClock=new Intl.DateTimeFormat('en-AU',{timeZone:'Australia/Sydney',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})
const activityDate=(value:string)=>activityClock.format(new Date(value)).replaceAll('/','-')
let activityTimer:ReturnType<typeof setInterval>,activityVersion=0
async function updateActivity(){
 if(document.hidden || !invoices.value.length)return
 const version=++activityVersion
 const ids=invoices.value.map(i=>i.id).join(',')
 const id=selectedInvoice.value?.id
 try{
   const snapshot:any=await adminFetch('/api/admin/accounting/invoice-activity?ids='+ids+(id?'&detail='+id:''))
   if(version!==activityVersion || id!==selectedInvoice.value?.id)return
   visitStats.value=snapshot.summary
   activityEvents.value=snapshot.events
   if(snapshot.stripeCredits){
     stripeCredits.value=snapshot.stripeCredits
     for(const credit of stripeCredits.value){
       const row=creditRows.value.find(c=>c.number==='CN-'+credit.number)
       if(row && credit.posted_at && !row.posted){
         row.posted=true
         row.url='/admin/accounting/credit-note?credit='+credit.id
       }
     }
   }
   activityError.value=false
   activityReady.value=true
 }catch{if(version===activityVersion)activityError.value=true}
}
watch(()=>selectedInvoice.value?.id,()=>{stripeCredits.value=[];activityEvents.value=[];void updateActivity()})
const creditRows=ref<any[]>([])
async function openInvoice(i: any) {
  creditRows.value=[]
  if(isSuperAdmin.value && ['issued','paid'].includes(i.status)){
    adminFetch('/api/admin/accounting/credit-notes?invoice='+i.id).then((rows:any)=>{if(selectedInvoice.value?.id===i.id)creditRows.value=rows}).catch(()=>{})
  }
  selectedInvoice.value = i
  payments.value = []
  historyLoading.value = true
  try {
    payments.value = await adminFetch(`/api/admin/accounting/customer-payments?invoice_id=${i.id}`)
  } catch {
    payments.value = []
  } finally {
    historyLoading.value = false
  }
}

function closeInvoice() {
  if (paymentOpen.value) return
  selectedInvoice.value = null
  payments.value = []
}

const balanceAfterPayment = computed(() =>
  selectedInvoice.value
    ? Math.max(0, Math.round((balance(selectedInvoice.value) - Number(form.amount || 0)) * 100) / 100)
    : 0,
)

const validPayment = computed(() => {
  if (!selectedInvoice.value) return false
  const amount = Number(form.amount || 0)
  return amount > 0 && amount <= balance(selectedInvoice.value) && Boolean(form.payment_date)
})

function openPayment() {
  if (!selectedInvoice.value || balance(selectedInvoice.value) <= 0) return
  form.amount = balance(selectedInvoice.value)
  form.payment_date = new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Sydney'}).format(new Date())
  form.payment_method = 'Bank Transfer'
  form.reference = ''
  form.notes = ''
  paymentError.value = ''
  paymentOpen.value = true
}

function closePayment() {
  if (saving.value) return
  paymentOpen.value = false
  paymentError.value = ''
}

async function savePayment() {
  if (!selectedInvoice.value || !validPayment.value) return
  const invoiceId = Number(selectedInvoice.value.id)
  const amount = Number(form.amount)
  saving.value = true
  paymentError.value = ''
  try {
    await adminFetch('/api/admin/accounting/customer-payments', {
      method: 'POST',
      body: { invoice_id: invoiceId, ...form },
    })
    paymentOpen.value = false
    await load(false)
    selectedInvoice.value = invoices.value.find((i) => Number(i.id) === invoiceId) || null
    if (selectedInvoice.value) {
      payments.value = await adminFetch(`/api/admin/accounting/customer-payments?invoice_id=${invoiceId}`)
    }
    msgType.value = 'success'
    msg.value = `Payment of ${money(amount)} recorded successfully.`
  } catch (e: any) {
    paymentError.value = e?.data?.statusMessage || e?.statusMessage || e?.message || 'Unable to record payment.'
  } finally {
    saving.value = false
  }
}

async function postOrder(o: any) {
  if (!await dialog.confirm(`Post Order #${o.id} to accounting? This creates a permanent invoice and journal.`)) return
  postingOrder.value = o.id
  try {
    const x: any = await adminFetch('/api/admin/accounting/post-order', { method: 'POST', body: { order_id: o.id } })
    msgType.value = 'success'
    msg.value = `${x.invoice_number || 'Invoice'} posted to accounting.`
    await load(false)
  } catch (e: any) {
    msgType.value = 'error'
    msg.value = e?.data?.statusMessage || e?.statusMessage || e?.message || 'Unable to post order.'
  } finally {
    postingOrder.value = null
  }
}

async function load(showSpinner = true) {
  if (showSpinner) loading.value = true
  if (showSpinner) msg.value = ''
  try {
    const [invoiceRows, unpostedRows] = await Promise.all([
      adminFetch('/api/admin/accounting/invoices'),
      adminFetch('/api/admin/accounting/unposted-orders'),
    ])
    invoices.value = invoiceRows || []
    void updateActivity()
    unposted.value = unpostedRows || []
  } catch (e: any) {
    msgType.value = 'error'
    msg.value = e?.data?.statusMessage || e?.statusMessage || e?.message || 'Unable to load Sales & Invoices.'
  } finally {
    loading.value = false
  }
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  if (paymentOpen.value) return closePayment()
  if (selectedInvoice.value) closeInvoice()
}

watch([selectedInvoice, paymentOpen], ([invoice, paying]) => {
  if (!import.meta.client) return
  document.body.style.overflow = invoice || paying ? 'hidden' : ''
})

onMounted(() => {
  activityTimer=setInterval(updateActivity,15000)
  document.addEventListener('visibilitychange',updateActivity)
  window.addEventListener('keydown', handleKeydown)
  load()
})

onBeforeUnmount(() => {
  clearInterval(activityTimer)
  document.removeEventListener('visibilitychange',updateActivity)
  window.removeEventListener('keydown', handleKeydown)
  document.body.style.overflow = ''
})
</script>

<style scoped>
.panel{@apply rounded-2xl border border-slate-200 bg-white shadow-sm}
.primary{@apply inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-black text-white transition hover:bg-blue-700 disabled:opacity-50}
.secondary{@apply inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50}
.input{@apply w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal normal-case tracking-normal text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100}
.field{@apply grid gap-1.5 text-xs font-black uppercase tracking-wide text-slate-500}
.label{@apply text-[11px] font-black uppercase tracking-wide text-slate-400}
.stat{@apply rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-blue-300 hover:shadow}
.stat span{@apply block text-xs font-black uppercase tracking-wide text-slate-500}
.stat strong{@apply mt-1 block text-xl font-black text-slate-950}
.stat small{@apply mt-1 block text-xs font-semibold text-slate-400}
.status{@apply inline-flex rounded-full px-2.5 py-1 text-[11px] font-black}
.status.paid{@apply bg-emerald-100 text-emerald-700}
.status.part{@apply bg-amber-100 text-amber-800}
.status.overdue{@apply bg-red-100 text-red-700}
.status.open{@apply bg-slate-100 text-slate-700}
.table-link{@apply font-black text-blue-600 hover:underline}
.modal-close{@apply flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-xl font-bold text-slate-600 hover:bg-slate-50}
.summary{@apply rounded-xl border border-slate-200 bg-white p-3}
.summary span{@apply block text-[11px] font-black uppercase tracking-wide text-slate-400}
.summary strong{@apply mt-1 block text-lg font-black text-slate-950}
.detail-card{@apply rounded-xl border border-slate-200 bg-white p-4}
.detail-title{@apply mb-3 font-black text-slate-950}
.detail-list>div{@apply flex justify-between gap-4 border-b border-slate-100 py-2 text-sm last:border-0}
.detail-list dt{@apply text-slate-500}
.detail-list dd{@apply text-right font-bold text-slate-900}
th{@apply border-b border-slate-200 bg-slate-50 px-4 py-3 text-left text-[11px] font-black uppercase tracking-wide text-slate-500}
td{@apply border-b border-slate-100 px-4 py-3 align-middle text-slate-700}
</style>
