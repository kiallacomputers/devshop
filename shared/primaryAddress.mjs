const states = new Set(['ACT','NSW','NT','QLD','SA','TAS','VIC','WA'])

export function completeAddress(a) {
  return !!a && ['full_name','address_line_1','suburb'].every(k =>
    typeof a[k]==='string' && a[k].trim().length>0
  ) && states.has(a.state) && /^\d{4}$/.test(String(a.postcode)) && a.country==='AU'
}

export function hasPrimary(rows) {
  return rows.some(a => a.is_primary===true && completeAddress(a))
}

export function needsAddressCheck(path) {
  return !/^\/(?:admin|auth|primary-address|account\/security|checkout\/success)(?:\/|$)/i.test(path)
}
