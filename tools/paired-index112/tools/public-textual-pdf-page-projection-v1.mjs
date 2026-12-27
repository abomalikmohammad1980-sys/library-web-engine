import {createHash} from 'node:crypto';
const sha=text=>createHash('sha256').update(text).digest('hex');
// New source projection only. It does not alter the published bookmarks contract,
// infer footnotes, run OCR, or certify agreement with a rendered printed page.
export async function projectTextualPdfPagesV1(pdf,{sourceSha256,parserVersion,onPage,maxOutputBytes=16777216}={}){
 if(typeof sourceSha256!=='string'||!/^[a-f0-9]{64}$/u.test(sourceSha256)||typeof parserVersion!=='string'||!parserVersion||parserVersion.length>128||typeof onPage!=='function'||!Number.isSafeInteger(maxOutputBytes)||maxOutputBytes<1||maxOutputBytes>16777216||!Number.isSafeInteger(pdf?.numPages)||pdf.numPages<1||pdf.numPages>100000)throw Error('pdf_text_projection_input');
 let totalBytes=0,lowTextPages=0;
 for(let pageIndex=0;pageIndex<pdf.numPages;pageIndex++){
  const page=await pdf.getPage(pageIndex+1);
  try{
   const content=await page.getTextContent({disableNormalization:true});if(!Array.isArray(content?.items)||content.items.length>100000)throw Error('pdf_text_projection_items');
   let text='',textBytes=0;const runs=[];
   for(const item of content.items){
    if(!Object.hasOwn(item,'str'))continue;if(typeof item.str!=='string'||typeof item.hasEOL!=='boolean'||item.str.length>480000)throw Error('pdf_text_projection_item');
    textBytes+=Buffer.byteLength(item.str)+1;if(textBytes>480000)throw Error('pdf_text_projection_page_bound');
    const start=text.length;text+=item.str;const end=text.length;text+=item.hasEOL?'\n':' ';
    const transform=item.transform;if(!Array.isArray(transform)||transform.length!==6||!transform.every(Number.isFinite))throw Error('pdf_text_projection_geometry');
    runs.push({start,end,transform:[...transform]});
   }
   if(Array.from(text.replace(/\s/gu,'')).length<20)lowTextPages++;
   const record={contract:'khizana-pdf-logical-page-text-projection/1',sourceSha256,parserVersion,pageIndex,pageNumber:pageIndex+1,text,textSha256:sha(text),runs,offsetUnit:'utf16',readingOrder:'pdfjs-content-item-order',footnotesClassified:false,printedQuoteVerified:false};
   totalBytes+=Buffer.byteLength(JSON.stringify(record))+1;if(totalBytes>maxOutputBytes)throw Error('pdf_text_projection_output_bound');await onPage(record);
  }finally{page.cleanup?.();}
 }
 return{contract:'khizana-pdf-logical-page-text-projection-manifest/1',sourceSha256,parserVersion,pages:pdf.numPages,lowTextPages,totalBytes,allPagesProjected:true,ocrPerformed:false,footnotesClassified:false,printedQuotesVerified:false,sourceCurrentAuthority:false,independentAcceptance:false,queryAccepted:false};
}
