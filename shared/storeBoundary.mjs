// DEV Shop is a storefront. Only the read-only catalogue and order fulfilment remain.
export function retired(input,method='GET'){
 let path
 try{path=decodeURIComponent(input.split('?')[0]).toLowerCase().replace(/\/+/g,'/').replace(/\/+$/,'')}
 catch{return true}
 if(/^\/(?:invoice|invoices|quote|quotes|accounting|purchasing|account\/(?:quotes|customer-accounting|invoices|statements|credit-notes))(\/|$)/.test(path))return true
 if(/^\/api\/(?:public\/)?(?:invoice[s]?|quote[s]?|manual-quotes|accounting|purchasing|credit-notes|account\/(?:quotes|customer-accounting|invoices|statements|credit-notes))(\/|$)/.test(path))return true
 if(/^\/api\/stripe\//.test(path))return !['/api/stripe/create-checkout','/api/stripe/webhook'].includes(path)
 if(!/^\/(?:api\/)?admin\//.test(path))return false
 const key=path.replace(/^\/(?:api\/)?admin\//,'')
 const read=method==='GET'||method==='HEAD'
 if(key==='products')return !read
 if(key==='products/supplier-sync')return false
 if(key==='categories'||key==='pricing-levels')return !path.startsWith('/api/')||!read
 if(/^orders\/\d+$/.test(key))return !read&&method!=='PUT'
 if(/^orders\/\d+\//.test(key))return !/^orders\/\d+\/(tracking|shipping)(\/|$)/.test(key)
 if(key==='orders')return !read
 if(/^(products|categories|freight|inventory|purchasing|pricing-levels|suppliers|stock|accounting|reports|orders|payments|payment-settings|refunds|credit-notes|invoices|banking|journals|quotes|manual-quotes|customer-quotes|purchase-orders|supplier-sync|leader|stocktake|pricing|financials)(\/|$)/.test(key))return true
 return /(^|\/)(invoice[s]?|refund[s]?|credits?|credit-notes|quotes?|manual-quotes|accounting|journals?|supplier-bills|stocktake)(\/|$)/.test(key)
}
