// Preserve calendar dates. Convert timestamps to the shop's local day.
const melbourne = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Australia/Melbourne', day: '2-digit', month: '2-digit', year: 'numeric'
})

export function formatSalesDate(value: unknown, fallback = '—'): string {
  if (!value) return fallback
  const raw = String(value)
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw)
  if (parts) return [parts[3], parts[2], parts[1]].join('-')
  const date = value instanceof Date ? value : new Date(raw)
  return Number.isNaN(date.getTime()) ? fallback : melbourne.format(date).replaceAll('/', '-')
}
