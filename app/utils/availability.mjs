// Only recent, positive warehouse counts support an in-stock claim.
export function availability(item, variant = null, now = Date.now()) {
  if (item?.has_variants) {
    const options = variant ? [variant] : (item.product_variants || [])
    return options.some(v => v.active !== false && Number(v.stock) > 0) ? 'stock' : 'backorder'
  }
  if (Number(item?.stock) > 0) return 'stock'
  const stamp = item?.leader_stock_updated_at
  const age = now - Date.parse(stamp || '')
  const positive = ['vic', 'nsw', 'qld', 'sa', 'wa'].some(state => Number(item?.['leader_stock_' + state]) > 0)
  if (age >= 0 && age < 36 * 3600000) return positive ? 'supplier' : 'backorder'
  return stamp || positive ? 'order' : 'backorder'
}

export const availabilityLabels = {
  stock: 'In stock locally',
  supplier: 'In stock with supplier',
  order: 'Available to order',
  backorder: 'On backorder'
}
