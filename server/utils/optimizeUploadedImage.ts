export async function optimizeUploadedImage(bytes:Buffer,mime:string,maxWidth=1600,maxHeight=1600){
 if(!["image/jpeg","image/png","image/webp"].includes(mime))return {bytes,mime};
 const {default:sharp}=await import("sharp");
 const source=sharp(bytes,{limitInputPixels:40000000});
 const metadata=await source.metadata();
 if((metadata.pages||1)!==1)return {bytes,mime};
 const candidate=await source.rotate().resize({width:maxWidth,height:maxHeight,fit:"inside",withoutEnlargement:true}).webp({quality:88}).toBuffer();
 return candidate.length<bytes.length?{bytes:candidate,mime:"image/webp"}:{bytes,mime};
}