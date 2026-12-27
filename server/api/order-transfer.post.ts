import {getAdminSupabase} from '~~/server/utils/adminAuth'
export default defineEventHandler(async event=>{
 setHeader(event,'Cache-Control','no-store')
 const {ticket}=await readBody(event)||{}
 if(typeof ticket!=='string'||!/^[a-f0-9-]{36}$/.test(ticket))throw createError({statusCode:400})
 const {data,error}=await getAdminSupabase().rpc('dev_order_packet',{p_ticket:ticket})
 if(error||!data)throw createError({statusCode:404})
 return data
})