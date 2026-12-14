import { escapeHtml } from "~~/server/utils/domainEmail"
import type { invoiceDocument } from "~~/server/utils/onlineInvoice"

export function renderInvoiceEmail(doc:Awaited<ReturnType<typeof invoiceDocument>>,url:string){
  const money=(n:number)=>new Intl.NumberFormat("en-AU",{style:"currency",currency:"AUD"}).format(n)
  const date=(d:string)=>new Date(d.slice(0,10)+"T00:00:00Z").toLocaleDateString("en-AU",{
    day:"numeric",month:"short",year:"numeric",timeZone:"UTC"
  })
  const balance=Math.max(0,Math.round((doc.total-doc.paid)*100)/100)
  const paid=doc.settled||balance===0
  const name=String(doc.customer||"").trim()
  const greeting=name&&!name.includes("@")?"Hi "+escapeHtml(name)+",":"Hello,"
  const action=paid?"View paid invoice":doc.stripe?"View invoice and test payment":"View invoice"
  const row=(label:string,value:string)=>`<tr>
    <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;color:#516379">${label}</td>
    <td align="right" style="padding:10px 0;border-bottom:1px solid #e2e8f0;font-weight:bold">${value}</td>
  </tr>`
  return `<!doctype html><html lang="en-AU"><head><meta name="viewport" content="width=device-width,initial-scale=1">
  <style>@media only screen and (max-width:480px){.pad{padding:22px 18px!important}.outer{padding:10px 6px!important}.brand{font-size:18px!important}}</style></head>
  <body style="margin:0;background:#edf3f8;font-family:Arial,Helvetica,sans-serif;color:#152d48">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">Test invoice · ${paid?"Paid in full":money(balance)+" AUD outstanding"}. Your PDF is attached.</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#edf3f8"><tr><td class="outer" align="center" style="padding:32px 12px">
  <!--[if mso]><table role="presentation" width="560"><tr><td><![endif]-->
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="max-width:560px;border-radius:14px;font:15px/1.5 Arial,Helvetica,sans-serif;color:#152d48">
  <tr><td class="pad" style="padding:22px 32px;border-top:5px solid #1665bc;border-radius:14px 14px 0 0">
    <table role="presentation" cellspacing="0" cellpadding="0"><tr>
      <td width="60"><img src="cid:kc-logo" width="48" height="48" alt="" style="display:block;border:0"></td>
      <td class="brand" style="font:bold 22px Arial,sans-serif;color:#102f54">Kialla Computers</td>
    </tr></table>
  </td></tr>
  <tr><td class="pad" bgcolor="#112f52" style="padding:26px 32px;color:#fff">
    <div style="font-size:13px;letter-spacing:1px;color:#c2ddfa">TEST INVOICE &nbsp; / &nbsp; ${escapeHtml(doc.number)}</div>
    <div style="font-size:34px;font-weight:bold;line-height:1.4;margin-top:6px">${paid?"Paid in full":money(balance)+" AUD"}</div>
    <div style="color:#dcecff">${paid?"No payment required":doc.due?"Due "+date(doc.due):"Amount due"}</div>
  </td></tr>
  <tr><td class="pad" style="padding:26px 32px">
    <p style="margin:0 0 8px">${greeting}</p>
    <p style="margin:0 0 14px">${paid?"Thank you. We&rsquo;ve received your test payment.":"Your invoice is ready to review."} A PDF copy is attached for your records.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font:15px Arial,sans-serif;color:#152d48">
      ${row("Issued",date(doc.issued))}
      ${row("Invoice total",money(doc.total))}
      ${row("GST included",money(doc.gst))}
      ${doc.paid>0?row("Amount paid",money(doc.paid)):""}
      ${row("Balance due",money(paid?0:balance))}
    </table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="padding-top:24px"></td></tr>
    <tr><td align="center" bgcolor="#1258ae" style="border-radius:8px;mso-padding-alt:15px 12px">
      <a href="${escapeHtml(url)}" style="display:block;padding:15px 12px;font:bold 16px Arial,sans-serif;text-decoration:none;color:#fff">${action}</a>
    </td></tr></table>
    <p style="font-size:13px;color:#50647a;text-align:center;margin:12px 0 22px">This link is private. Please don&rsquo;t forward it.</p>
    <div style="background:#fff5dc;color:#704308;padding:12px 16px;border-radius:6px;font-size:14px"><strong>Sandbox only.</strong> ${!paid&&doc.stripe?"Use a Stripe test card. ":""}Do not transfer real money.</div>
  </td></tr></table>
  <!--[if mso]></td></tr></table><![endif]-->
  </td></tr></table></body></html>`
}
