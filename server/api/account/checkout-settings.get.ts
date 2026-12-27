import {requireRequestUser} from "~~/server/utils/requestUser"
import {getAdminSupabase} from "~~/server/utils/adminAuth"
export default defineEventHandler(async event=>{
 await requireRequestUser(event)
 setHeader(event,'Cache-Control','no-store')
 const {data,error}=await getAdminSupabase().from('accounting_payment_settings').select('payto_enabled,eft_enabled').eq('id',1).single()
 if(error)throw createError({statusCode:503})
 return {payto:data.payto_enabled,eft:data.eft_enabled,processingFee:0,processingFeeEnabled:false}
})