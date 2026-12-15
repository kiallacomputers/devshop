import { formatSalesDate } from '~~/shared/utils/formatSalesDate'
import { encodeInvoicePages } from '~~/server/utils/invoicePdf'
import { escapeHtml } from '~~/server/utils/domainEmail'

const money=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format
const cents=(v:number)=>Math.round(Number(v)*100)
const amount=(n:number)=>money(n/100)
const emailOf=(i:any)=>String(i.customer_email||'').trim().toLowerCase()

export function statementData(records:any[],today:string,openOnly:boolean,terms=14) {
  const rows=records.filter(i=>!openOnly||cents(i.total)>cents(i.paid_amount))
  if (!rows.length) return null
  const last=rows[rows.length-1]
  const email=emailOf(last)
  const valid=/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(email)&&rows.every(i=>emailOf(i)===email)
  const thresholds=terms>=30?[30,60,90]:[7,14,30]
  const [first,second,lastDay]=thresholds
  const bands=[
    {label:'Current',start:0},
    {label:first+' Days',start:first},
    {label:second+' Days',start:second},
    {label:lastDay+' Days+',start:lastDay}
  ].map(b=>({...b,total:0,late:false}))
  let balance=0,overdue=0,undated=0
  const lines=rows.map(i=>{
    const paid=cents(i.paid_amount),due=cents(i.total)-paid
    balance+=due
    const dated=Number.isFinite(Date.parse(i.due_date))
    const late=due>0&&dated?Math.max(0,(Date.parse(today)-Date.parse(i.due_date))/86400000):0
    if(late>0)overdue+=due
    const age=(Date.parse(today)-Date.parse(i.invoice_date))/86400000
    if(!Number.isFinite(age))undated+=due
    else{
      const index=age>=lastDay?3:age>=second?2:age>=first?1:0
      bands[index].total+=due
      if(late>0)bands[index].late=true
    }
    const details:string[]=[]
    let receipts=0,offset=0
    for(const p of i.receipts||[]){
      receipts+=cents(p.amount)
      details.push([formatSalesDate(p.day),'Payment',p.method,p.ref,money(p.amount)].filter(Boolean).join(' - '))
    }
    if(paid>receipts)details.push(['Payment recorded on invoice',i.payment_method,i.payment_reference,amount(paid-receipts)].filter(Boolean).join(' - '))
    for(const c of i.credits||[]){
      const applied=cents(c.offset),refund=cents(c.amount)-applied
      offset+=applied
      const ref=formatSalesDate(c.day)+' - CN-'+c.ref
      if(applied)details.push(ref+' - Balance credit '+amount(applied))
      if(refund)details.push(ref+' - Refunded '+amount(refund))
    }
    return {late,number:i.invoice_number,issued:formatSalesDate(i.invoice_date),due:formatSalesDate(i.due_date,'-'),
      invoiced:amount(cents(i.total)+offset),paid:amount(paid),balance:amount(due),details}
  })
  if(undated)bands.push({label:'No issue date',start:-1,total:undated,late:false})
  const ageing=bands.map(b=>({label:b.label,value:amount(b.total),
    color:b.total&&b.late?(b.start>=lastDay?'#b91c1c':'#92400e'):'#17243a'}))
  return {ageing,terms,name:last.customer_name||'Customer',email:valid?email:'',date:formatSalesDate(today),
    scope:openOnly?'Outstanding invoices':'Full account history',balance:amount(balance),overdue:amount(overdue),lines,
    filename:(openOnly?'Outstanding-Statement-':'Account-Statement-')+formatSalesDate(today)+'.pdf'}
}
type Statement=NonNullable<ReturnType<typeof statementData>>
const clean=(s:string)=>s.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7e]/g,'?')
const escape=(s:string)=>clean(s).replace(/[\\()]/g,'\\$&')
const wrap=(s:string,n:number)=>s.replace(/\s+/g,' ').match(new RegExp('.{1,'+n+'}(?:\\s|$)|.{1,'+n+'}','g'))||[]

export function statementPdf(doc:Statement){
  const pages:string[][]=[]
  let page:string[]=[], y=0
  function text(x:number,at:number,s:string,size=10,bold=false){
    page.push('BT /'+(bold?'F2':'F1')+' '+size+' Tf 1 0 0 1 '+x+' '+at+' Tm ('+escape(s)+') Tj ET')
  }
  function right(x:number,s:string,size=9,bold=false){
    const w=[...s].reduce((n,c)=>n+('.,'.includes(c) ? .278 : .556),0)
    text(Math.round(x-w*size),y,s,size,bold)
  }
  function rule(){page.push('48 '+y+' m 547 '+y+' l S')}
  function start(){
    page=[];pages.push(page)
    page.push('q 64 0 0 64 48 730 cm /Im1 Do Q')
    text(126,776,'KIALLA COMPUTERS',22,true)
    text(126,757,'Computer Sales, Service & ICT Solutions')
    text(425,790,'ACCOUNT STATEMENT',10,true)
    text(425,771,doc.date)
    y=716;rule();y-=23
    text(48,y,'STATEMENT FOR',11,true);text(380,y,doc.scope,10,true);y-=17
    for(const s of [doc.name,doc.email])for(const part of wrap(s,64)){text(48,y,part);y-=13}
    y-=16
    text(48,y,'INVOICE',9,true);text(153,y,'ISSUED',9,true);text(217,y,'DUE',9,true)
    text(311,y,'INVOICED',9,true);text(408,y,'PAID',9,true);text(498,y,'BALANCE',9,true)
    y-=8;rule();y-=18
  }
  start()
  for(const l of doc.lines){
    const notes=[...(l.late?[l.late+" days overdue"]:[]),...l.details].flatMap(s=>wrap(s,90))
    if(y<80+Math.min(notes.length,25)*13)start()
    text(48,y,l.number,9,true);text(153,y,l.issued,9);text(217,y,l.due,9)
    right(357,l.invoiced);right(445,l.paid);right(547,l.balance,9,true);y-=15
    for(const part of notes){
      if(y<65){start();text(48,y,l.number+' (continued)',9,true);y-=15}
      text(56,y,part,8);y-=13
    }
    y-=8
  }
  if(y<214)start()
  rule();y-=19;text(48,y,'AGED BALANCE BY INVOICE DATE',9,true);y-=17
  const width=499/doc.ageing.length
  doc.ageing.forEach((band,i)=>{
    const x=Math.round(48+i*width)
    text(x,y,band.label.replace('–','-'),9,true)
    page.push(band.color==='#b91c1c'?'0.72 0.11 0.11 rg':band.color==='#92400e'?'0.57 0.25 0.05 rg':'0 g')
    text(x,y-15,band.value,9,true)
    page.push('0 g')
  })
  y-=28;rule();y-=23;text(325,y,'Overdue');right(547,doc.overdue,10);y-=22
  text(325,y,'BALANCE (AUD)',12,true);right(547,doc.balance,12,true)
  y-=30;text(48,y,'Refunds are shown separately from credits applied to the invoice balance.',9)
  y-=14;text(48,y,'Thank you for purchasing from Kialla Computers.',9)
  pages.forEach((p,i)=>{page=p;text(477,30,'Page '+(i+1)+' of '+pages.length,8)})
  return encodeInvoicePages(pages)
}

export function statementEmail(doc:Statement){
  return '<div style="background:#edf3f8;padding:24px;font:15px Arial,sans-serif;color:#152d48"><div style="max-width:560px;margin:auto;background:white;padding:24px">'+
    '<strong style="color:#1954ac">KIALLA COMPUTERS</strong><h2>Account statement</h2><p>Hi '+escapeHtml(doc.name)+',</p>'+
    '<p>Your statement as at '+doc.date+' is attached as a PDF.</p><p>'+doc.scope+'</p>'+
    '<strong>Aged balance by invoice date</strong><table style="width:100%">'+doc.ageing.map(b=>'<tr><td>'+b.label+'</td><td align="right" style="color:'+b.color+'">'+b.value+'</td></tr>').join('')+'</table>'+
    '<p>Overdue &nbsp; '+doc.overdue+'</p><p><strong>Balance (AUD) &nbsp; '+doc.balance+'</strong></p>'+
    '<p>If you have any questions, please reply to this email.</p><p>Kialla Computers</p></div></div>'
}
