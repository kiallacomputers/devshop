export function address(value) {
  const raw = String(value || '').trim()
  if (/^[0-9.]+$/.test(raw) && raw.split('.').length === 4 &&
      raw.split('.').every(x => /^(0|[1-9]\d{0,2})$/.test(x) && Number(x) < 256)) return raw
  if (!raw.includes(':') || !/^[a-fA-F0-9:.]+$/.test(raw)) return ''
  try {
    const ip = new URL('https://[' + raw + ']/').hostname.slice(1,-1)
    if (ip.startsWith('::ffff:')) {
      const [a,b] = ip.slice(7).split(':').map(n => parseInt(n,16))
      return [a>>8,a&255,b>>8,b&255].join('.')
    }
    return ip
  } catch { return '' }
}

export function callback(method, path) {
  return method === 'POST' && ['/api/stripe/webhook','/api/order-transfer','/api/accounting-payto'].includes(path)
}

export function denial(rules, ip, country) {
  if (!ip) return 'unknown IP'
  if (rules.blocked.includes(ip)) return 'blocked IP'
  if (rules.australia_only && country !== 'AU' && !rules.trusted.includes(ip)) return 'country'
  return ''
}
