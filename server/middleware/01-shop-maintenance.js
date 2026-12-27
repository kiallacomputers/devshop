import {readShopMaintenance} from '../utils/shopMaintenance'
export default defineEventHandler(async (event) => {
  const path = getRequestURL(event).pathname.toLowerCase().replace(/\/+$/, '') || '/'
  const checkout = /^\/api\/(stripe\/create-checkout|account\/quotes\/[^/]+\/checkout)$/.test(path)
  if (!checkout) {
    if (!['GET','HEAD'].includes(event.method)) return
    if (/^\/(api|_nuxt|_ipx|\.netlify|\.well-known|admin|auth|login|account|invoice|payto-return|checkout\/success)(\/|$)/.test(path)) return
    if (/\.(png|webp|ico|jpg|jpeg|svg|avif|gif|woff2?|css|js|mjs|txt|xml|webmanifest)$/.test(path)) return
  }
  const state=await readShopMaintenance().catch(()=>({enabled:true,message:'Our online shop is temporarily unavailable. Please try again later.',expected_at:null}))
  if(state.enabled===false) return
  const message=state.message.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  const estimate=state.expected_at && Date.parse(state.expected_at)>Date.now()
    ? '<p>Expected reopening: '+new Date(state.expected_at).toLocaleString('en-AU',{dateStyle:'full',timeStyle:'short',timeZone:'Australia/Sydney'})+' (Sydney time)</p>' : ''
  setResponseStatus(event, 503)
  setResponseHeader(event, 'Cache-Control', 'no-store')
  setResponseHeader(event, 'Retry-After', '3600')
  if (checkout) return { statusCode: 503, statusMessage: 'Shop under maintenance', message: 'Our online shop is temporarily closed for maintenance. Please try again later.' }
  setResponseHeader(event, 'Content-Type', 'text/html; charset=utf-8')
  return `<!doctype html>
<html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Shop under maintenance | Kialla Computers</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#07192c;color:white;font:17px/1.55 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;padding:24px}
main{width:min(100%,610px);padding:clamp(22px,5vw,48px);background:#102942;border-top:4px solid #fb923c}
header{display:flex;align-items:center;gap:14px;font-weight:700;font-size:20px}img{border-radius:12px}
h1{font-size:clamp(30px,5vw,44px);line-height:1.12;letter-spacing:-.035em;margin:36px 0 16px}
p{color:#d4e2ee;margin:0 0 26px}a{color:#8fe8ff;overflow-wrap:anywhere;text-underline-offset:4px}
nav{display:flex;flex-wrap:wrap;gap:12px 22px;align-items:center;font-size:16px}
nav a:first-child{background:#fb923c;color:#07192c;padding:10px 16px;text-decoration:none;font-weight:700;border-radius:5px}
footer{margin-top:32px;padding-top:18px;border-top:1px solid #38546e;font-size:15px}
</style></head><body><main>
<header><img src="/favicon.png" alt="" width="56" height="56">Kialla Computers</header>
<h1>Our online shop is under maintenance</h1>
<p style="white-space:pre-line;overflow-wrap:anywhere">${message}</p>${estimate}
<nav><a href="tel:+61457826441">0457 826 441</a><a href="mailto:sales@kiallacomputers.com.au">sales@kiallacomputers.com.au</a></nav>
<footer><a href="https://www.kiallacomputers.com.au/">Visit the Kialla Computers website &rarr;</a></footer>
</main></body></html>`
})
