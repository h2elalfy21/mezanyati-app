import {getDocument,GlobalWorkerOptions} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {inferPdfReceipt,pdfTextRows} from '../lib/receipt-pdf.mjs';
export async function readReceiptPdf(file,recognizeImage,isCurrent){
 GlobalWorkerOptions.workerSrc=new URL('/receipt-ocr/pdf.worker.min.mjs',window.location.origin).href;
 const task=getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,disableFontFace:true,useSystemFonts:false,stopAtErrors:true,maxImageSize:12000000});
 try{
  const pdf=await task.promise;
  if(pdf.numPages>12)return {tooLong:true};
  const pages=[];
  for(let i=1;i<=pdf.numPages&&isCurrent();i++){
   const page=await pdf.getPage(i);
   try{
    const rows=pdfTextRows((await page.getTextContent()).items);
    if(rows.trim().length<20&&pdf.numPages===1&&isCurrent()){
     const v=page.getViewport({scale:1});
     const viewport=page.getViewport({scale:Math.min(4,1750/Math.max(v.width,v.height))});
     const canvas=document.createElement('canvas');
     canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
     try{
      await page.render({canvasContext:canvas.getContext('2d'),viewport,background:'#fff'}).promise;
      return {result:isCurrent()?await recognizeImage(canvas):null};
     }finally{canvas.width=1;canvas.height=1}
    }
    pages.push(rows);
   }finally{page.cleanup()}
  }
  return {result:isCurrent()?inferPdfReceipt(pages):null};
 }finally{await task.destroy()}
}

