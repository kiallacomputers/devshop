import {retired} from '~~/shared/storeBoundary.mjs'
export default defineEventHandler(event=>{
 const path=getRequestURL(event).pathname
 if(retired(path,event.method)){
  if(!path.startsWith('/api/')&&event.method==='GET')return sendRedirect(event,path.startsWith('/admin/')?'/admin':'/',302)
  throw createError({statusCode:410,statusMessage:'Managed in Accounting DEV'})
 }
})