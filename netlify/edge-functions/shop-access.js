import {address, callback, denial} from '../../shared/shopAccess.mjs'

let cached, pending
async function database(path, body) {
  const key = Netlify.env.get('SUPABASE_SECRET_KEY')?.trim()
  if (!key) throw Error('Missing runtime key')
  const headers = {apikey:key, 'Content-Type':'application/json'}
  if (!key.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + key
  const response = await fetch('https://jwnpjwgjmufxipttjqdp.supabase.co/rest/v1/' + path, {
    method: body ? 'POST' : 'GET', headers, redirect:'error',
    body: body && JSON.stringify(body), signal:AbortSignal.timeout(3500)
  })
  if (!response.ok) throw Error('Shop policy storage unavailable')
  if (!body) return response.json()
}

async function rules() {
  if (cached?.until > Date.now()) return cached.value
  pending ??= database('shop_access_rules?id=eq.1&select=australia_only,blocked,trusted')
    .then(([value]) => {
      if (typeof value?.australia_only !== 'boolean' || !Array.isArray(value.blocked) ||
          !Array.isArray(value.trusted)) throw Error('Invalid policy')
      cached = {value, until:Date.now()+30000}
      return value
    }).finally(() => { pending = undefined })
  return pending
}

export default async function shopAccess(request, context) {
  const path = new URL(request.url).pathname
  const ip = address(context.ip)
  const code = context.geo?.country?.code
  const country = /^[A-Z]{2}$/.test(code || '') ? code : 'ZZ'
  const headers = new Headers(request.headers)
  headers.delete('x-kc-edge-ip')
  headers.delete('x-kc-edge-country')
  if (!callback(request.method, path)) {
    let policy
    try { policy = await rules() } catch {
      return new Response('Shop temporarily unavailable. Please retry shortly.', {
        status:503, headers:{'Cache-Control':'no-store','Retry-After':'30'}
      })
    }
    const reason = denial(policy,ip,country)
    if (reason) {
      if (ip) context.waitUntil(database('shop_access_denials',{ip,country,reason})
        .catch(() => console.error('Could not record Shop access denial')))
      return new Response('Access to this shop is restricted. Contact Kialla Computers for assistance.', {
        status:403, headers:{'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'}
      })
    }
    headers.set('x-kc-edge-ip',ip)
    headers.set('x-kc-edge-country',country)
  }
  return context.next(new Request(request,{headers}))
}
