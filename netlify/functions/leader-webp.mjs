import sharp from 'sharp'
import {createHash} from 'node:crypto'

export const config={schedule:'*/5 * * * *'}
const root='https://jwnpjwgjmufxipttjqdp.supabase.co'
const bucket='products'
const digest=value=>createHash('sha256').update(value).digest('hex')
const maxBytes=12*1024*1024
async function download(src){
 const u=new URL(src)
 if(u.origin!=='https://partner.leadersystems.com.au'||!u.pathname.startsWith('/Images/')||u.username||u.password||src.length>2048)throw Error('source')
 const r=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(6500)})
 if(!r.ok||Number(r.headers.get('content-length'))>maxBytes)throw Error('download-'+r.status)
 const chunks=[]
 let total=0
 for await(const chunk of r.body){
  if((total+=chunk.length)>maxBytes)throw Error('oversize')
  chunks.push(chunk)
 }
 const image=sharp(Buffer.concat(chunks),{limitInputPixels:36000000,failOn:'error'})
 if(!['jpeg','png','webp','gif','avif','heif'].includes((await image.metadata()).format))throw Error('format')
 return image.rotate().resize({width:1800,height:1800,fit:'inside',withoutEnlargement:true}).webp({quality:85,effort:3}).toBuffer()
}
export default async function mirror(){
 const start=Date.now()
 const key=(process.env.NUXT_SUPABASE_SECRET_KEY||process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY||'').trim().replace(/^(['"])(.*)\1$/,'$2').trim()
 if(!key)throw Error('Missing server key for product photos')
 const headers={apikey:key,...(key.startsWith('sb_secret_')?{}:{authorization:'Bearer '+key})}
 async function api(path,body,method='POST',binary=false){
  const r=await fetch(root+path,{method,headers:{...headers,'content-type':binary?'image/webp':'application/json',...(binary?{'cache-control':'31536000'}:{})},
   body:binary?body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(5000)})
  if(!r.ok){
   const msg=await r.json().catch(()=>({}))
   if(binary&&(r.status===409||msg.error==='Duplicate'||msg.statusCode==='409'))return
   if(method==='GET'&&(r.status===404||msg.statusCode==='404'))return null
   throw Error((binary?'upload':path.split('/')[1])+'-'+r.status)
  }
  return r.json()
 }
 const batch=done=>api('/rest/v1/rpc/kc_webp_batch',{done})
 const pending=await batch([])
 if(!pending.length)return
 if(bucket!=='products'){
  const info=await api('/storage/v1/bucket/'+bucket,undefined,'GET')
  if(!info)await api('/storage/v1/bucket',{id:bucket,name:bucket,public:false,file_size_limit:12582912,allowed_mime_types:['image/webp']})
  else if(info.public)throw Error('Accounting photo bucket must be private')
 }
 const results=[],errors={}
 async function processNext(){
  while(pending.length&&Date.now()-start<11500){
   const {src,path:previous}=pending.shift()
   try{
    const data=await download(src)
    const path='leader/'+digest(src)+'/'+digest(data)+'.webp'
    if(previous!==path)await api('/storage/v1/object/'+bucket+'/'+path,data,'POST',true)
    results.push({src,path})
   }catch(e){
    const type=/^(download-\d+|upload-\d+|oversize|format|source)$/.test(e.message)?e.message:'image'
    errors[type]=(errors[type]||0)+1
    if(!type.startsWith('upload'))results.push({src,path:null})
   }
  }
 }
 await Promise.all(Array.from({length:4},processNext))
 if(results.length)await batch(results)
 console.info('Supplier WebP',results.filter(r=>r.path).length,errors)
}