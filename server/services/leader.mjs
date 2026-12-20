// Only the server reads the private, uncompressed CSV feed.
const messages = {
  setup: 'Set LEADER_FEED_URL in Netlify to the uncompressed Leader CSV link with headings.',
  auth: 'Leader returned a login page or denied access. Renew the private feed link in Netlify.',
  network: 'Leader did not respond successfully. Check the feed link and try again.',
  format: 'Select the uncompressed CSV with headings. This download is not a valid CSV.',
  size: 'Feed exceeds the 40 MB safety limit.',
  coverage: 'Less than 80% of linked items matched or all stock was zero. No updates applied.',
  pricing: 'Check the standard pricing level and Leader costs.',
  database: 'Could not confirm the database operation. Check run history before retrying.'
}
class FeedError extends Error {}
const fail = key => { throw new FeedError(messages[key]) }
function* rows(s) {
  let row=[], val='', quoted=false, closed=false
  for(let i=0;i<=s.length;i++) {
    const c=i===s.length?'\n':s[i]
    if(quoted) {
      if(c!=='"') val+=c
      else if(s[i+1]==='"'){ val+='"'; i++ }
      else { quoted=false; closed=true }
    } else if(c===','||c==='\n'||c==='\r') {
      row.push(val.trim()); val=''; closed=false
      if(c!==',') {
        if(row.some(Boolean)) yield row
        row=[]
        if(c==='\r'&&s[i+1]==='\n') i++
      }
    } else if(closed) fail('format')
    else if(c==='"'&&!val) quoted=true
    else val+=c
    if(val.length>500000||row.length>300) fail('format')
  }
  if(quoted) fail('format')
}
export function parseLeader(csv) {
  if(/^\s*</.test(csv)) fail('auth')
  if(csv.startsWith('PK')||csv.includes('\0')) fail('format')
  const it=rows(csv.replace(/^\uFEFF/,''))
  const headers=it.next().value?.map(h=>h.toLowerCase().replace(/[^a-z0-9]/g,''))
  if(!headers) fail('format')
  const fields={
    sku:['stockcode','stockid','leaderstockcode','productcode'],
    cost:['dealerbuyprice','dealerbuypriceexgst','buypriceexgst','dealerpriceexgst'],
    vic:['melbourne','vic'],nsw:['sydney','sydeny','nsw'],qld:['brisbane','qld'],sa:['adelaide','sa'],wa:['perth','wa']
  }
  const columns={}
  for(const [key,names] of Object.entries(fields)) {
    const options=['sku','cost'].includes(key)?names:names.flatMap(n=>[n,'availability'+n,'stock'+n,n+'stock',n+'qty','qty'+n])
    const ids=headers.map((h,i)=>options.includes(h)?i:-1).filter(i=>i>=0)
    if(ids.length!==1) throw new FeedError('Missing or ambiguous CSV heading for '+key.toUpperCase()+'. Check the Leader export.')
    columns[key]=ids[0]
  }
  const feed=Object.create(null)
  let n=1
  for(const row of it) {
    n++
    if(row.length!==headers.length) fail('format')
    const sku=row[columns.sku].toUpperCase()
    if(!sku||sku.length>150||sku.includes('\uFFFD')||feed[sku]) throw new FeedError('Blank, invalid or duplicate stock code at record '+n+'.')
    const cost=row[columns.cost].replace(/^\$\s*/,'')
    if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(cost)) throw new FeedError('Unexpected dealer price at record '+n+'.')
    const data={cost:Number(cost.replaceAll(',',''))}
    if(data.cost<=0||data.cost>9999999) throw new FeedError('Invalid dealer price at record '+n+'.')
    for(const key of ['vic','nsw','qld','sa','wa']) {
      const v=row[columns[key]]
      if(!/^\d{1,7}$/.test(v)) throw new FeedError('Unexpected '+key.toUpperCase()+' stock at record '+n+'.')
      data[key]=Number(v)
    }
    feed[sku]=data
  }
  if(n===1) fail('format')
  return feed
}

export async function downloadLeader(link) {
  let url
  try {url=new URL(link)} catch {fail('setup')}
  if(url.protocol!=='https:'||url.port||url.username||url.password||
    !/^(?:[a-z0-9-]+\.)*leadersystems\.com\.au$/.test(url.hostname)) fail('setup')
  try {
    const res=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(15000)})
    if([401,403].includes(res.status)||res.status>=300&&res.status<400) fail('auth')
    if(!res.ok||!res.body) fail('network')
    const parts=[]
    let size=0
    for await(const chunk of res.body) {
      size+=chunk.length
      if(size>40*1024*1024) fail('size')
      parts.push(chunk)
    }
    return parseLeader(Buffer.concat(parts).toString('utf8'))
  } catch(e) {
    if(e instanceof FeedError) throw e
    fail('network')
  }
}

export async function runLeader(db,link,source,preview) {
  const fetched=new Date().toISOString()
  try {
    const feed=await downloadLeader(link)
    const {data,error}=await db.rpc('leader_import',{feed,origin:source,fetched,preview})
    if(error) fail(error.message==='coverage'?'coverage':error.message==='invalid pricing'?'pricing':'database')
    return {...data,rows:Object.keys(feed).length}
  } catch(e) {
    const issue=e instanceof FeedError?e.message:messages.database
    if(!preview) {
      try {await db.from('leader_feed_runs').insert({source,issue})} catch {}
    }
    return {issue}
  }
}
