import {retired} from '~~/shared/storeBoundary.mjs'
export default defineNuxtRouteMiddleware(to=>{
 if(retired(to.path))return navigateTo(to.path.startsWith('/admin/')?'/admin':'/',{replace:true})
})