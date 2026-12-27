import {getAdminSupabase} from '~~/server/utils/adminAuth'
export default defineEventHandler(async event=>{
 const photo=getRouterParam(event,'id')||''
 if(!/^[a-zA-Z0-9_-]{1,100}$/.test(photo))throw createError({statusCode:404})
 const {data,error}=await getAdminSupabase().rpc('dev_store_photo',{photo})
 const m=/^data:image\/webp;base64,([A-Za-z0-9+/=]+)$/.exec(data?.image||'')
 if(error||!m)throw createError({statusCode:404})
 setResponseHeader(event,'Content-Type','image/webp')
 setResponseHeader(event,'Cache-Control','public,max-age=300')
 return Buffer.from(m[1],'base64')
})