import {sandboxCardAvailable} from '~~/shared/cardAuthentication.mjs'
import {requireRequestUser} from "~~/server/utils/requestUser"
import {accountingDelivery} from "~~/server/utils/freight"
export default defineEventHandler(async event=>{
 await requireRequestUser(event)
 setHeader(event,'Cache-Control','no-store')
 const data=await accountingDelivery()
 return {card:sandboxCardAvailable(data,useRuntimeConfig()),payto:data.payto_enabled,eft:data.eft_enabled,processingFee:0,processingFeeEnabled:false}
})