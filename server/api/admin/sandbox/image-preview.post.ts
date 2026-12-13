import {getAdminSupabase,requireSuperAdmin} from "~~/server/utils/adminAuth";
export default defineEventHandler(async event=>{
 await requireSuperAdmin(event);
 setHeader(event,"Cache-Control","no-store");
 const body=await readBody(event);
 const name=body?.name;
 if(typeof name!=="string" || !name || name.length>1024 || name.split("/").some(s=>!s||s==="."||s==="..") || /[\\\x00-\x1f]/.test(name)) throw createError({statusCode:400,statusMessage:"Invalid storage path"});
 const db=getAdminSupabase();
 const {data:audit,error:auditError}=await db.rpc("devkc_image_audit");
 let row=audit?.largest?.find((r:any)=>r.name===name);
 if(!row){const eligible=await db.rpc("devkc_bulk_image_candidates");if(!eligible.error)row=eligible.data?.find((r:any)=>r.name===name);}
 if(auditError || !row || !["image/jpeg","image/png"].includes(row.mime) || Number(row.bytes)>10485760) throw createError({statusCode:400,statusMessage:"Image is not eligible for preview"});
 const {data,error}=await db.storage.from("products").download(name);
 if(error||!data||data.size>10485760) throw createError({statusCode:400,statusMessage:"Unable to read eligible image"});
 const bytes=Buffer.from(await data.arrayBuffer());
 const {default:sharp}=await import("sharp");
 const source=sharp(bytes,{limitInputPixels:40000000});
 const metadata=await source.metadata();
 if((metadata.pages||1)!==1 || !["jpeg","png"].includes(metadata.format||"")) throw createError({statusCode:400,statusMessage:"Unsupported image"});
 const candidate=await source.rotate().resize({width:1600,height:1600,fit:"inside",withoutEnlargement:true}).webp({quality:88}).toBuffer({resolveWithObject:true});
 const thumbnail=await sharp(candidate.data).resize({width:640,height:640,fit:"inside",withoutEnlargement:true}).webp({quality:88}).toBuffer();
 return {comparison:"data:image/webp;base64,"+thumbnail.toString("base64"),name,originalBytes:bytes.length,compressedBytes:candidate.data.length,savingsPercent:Math.round((1-candidate.data.length/bytes.length)*1000)/10,width:candidate.info.width,height:candidate.info.height,beneficial:candidate.data.length<bytes.length};
});
