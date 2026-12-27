import {projectTextualPdfPagesV1} from './public-textual-pdf-page-projection-v1.mjs'
import {publicBookSourceLimitV1,PDF_TEXT_PREPARATION_V1,PDF_TEXT_AND_BOOKMARKS_V1} from '../alpha-publish/functions/api/_public-book-pdf-preparation-v1.js'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'

export const PDF_CLASSIFICATION_CONTRACT='pdf-source-classification/1'
const MAX_OUTPUT=16*1024*1024

/** All pages are inspected; an interrupted/oversized extraction never becomes ready.
 * Called only inside the existing bounded extraction executor, not a Pages request. */
export async function extractPdfDocumentBookmarks(pdf,{sourceSha256,parserVersion,onProgress}={}){
 if(!/^[a-f0-9]{64}$/.test(sourceSha256??'')||typeof parserVersion!=='string'||!parserVersion.length)throw Error('pdf_provenance_required')
 if(!Number.isSafeInteger(pdf.numPages)||pdf.numPages<1||pdf.numPages>100000)throw Error('pdf_page_bound')
 const headings=[],stack=(await pdf.getOutline()??[]).map(item=>({item,depth:0})).reverse()
 let visited=0,outputBytes=0,lowTextPages=0,invalidBookmarks=0
 const reserve=value=>{outputBytes+=Buffer.byteLength(JSON.stringify(value));if(outputBytes>MAX_OUTPUT)throw Error('extraction_output_bound')}
 while(stack.length){
  const {item,depth}=stack.pop()
  if(++visited>100000||depth>128)throw Error('pdf_outline_bound')
  // A dangling outline reference does not invalidate the page tree. Reject that
  // bookmark rather than aborting a readable PDF or inventing its destination.
  let pageIndex
  try{const destination=typeof item.dest==='string'?await pdf.getDestination(item.dest):item.dest
   if(item.title?.trim()&&Array.isArray(destination)&&destination.length){const ref=destination[0];pageIndex=typeof ref==='number'?ref:await pdf.getPageIndex(ref);if(!Number.isSafeInteger(pageIndex)||pageIndex<0||pageIndex>=pdf.numPages)pageIndex=undefined}
  }catch{pageIndex=undefined}
  if(item.title?.trim()&&pageIndex!==undefined){const heading={value:item.title.trim(),pageIndex};reserve(heading);headings.push(heading)}
  else if(item.title?.trim()&&item.dest)invalidBookmarks++
  for(let i=(item.items?.length??0)-1;i>=0;i--)stack.push({item:item.items[i],depth:depth+1})
 }
 for(let pageIndex=0;pageIndex<pdf.numPages;pageIndex++){
  onProgress?.(pageIndex)
  const page=await pdf.getPage(pageIndex+1)
  try{
   const content=await page.getTextContent()
   // PDF.js supplies logical text strings; do not reverse Arabic glyphs or rewrite it.
   const text=content.items.filter(item=>typeof item.str==='string').map(item=>item.str+(item.hasEOL?'\n':' ')).join('').trim()
   if(Array.from(text.replace(/\s/gu,'')).length<20)lowTextPages++
  }finally{page.cleanup?.()}
 }
 const ocrRequired=lowTextPages*5>=pdf.numPages*4
 const result={coverageMode:'pdf-bookmarks-only',rows:[],headings,pdfClassification:{contract:PDF_CLASSIFICATION_CONTRACT,sourceSha256,parserVersion,pageCount:pdf.numPages,lowTextPages,kind:ocrRequired?'scanned':'text',ocrPending:ocrRequired,...(invalidBookmarks?{invalidBookmarks}:{})}}
 if(Buffer.byteLength(JSON.stringify(result))>MAX_OUTPUT)throw Error('extraction_output_bound')
 return result
}

export async function loadBookmarkParser(){
 const require=createRequire(new URL('../app/package.json',import.meta.url))
 return import(pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href)
}
export async function extractPublicPdfBookmarks(bytes,onProgress){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength>64*1024*1024)throw Error('pdf_source_bound')
 const sourceSha256=createHash('sha256').update(bytes).digest('hex')
 const pdfjs=await loadBookmarkParser()
 const task=pdfjs.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,useSystemFonts:false,disableFontFace:true,stopAtErrors:true})
 try{return await extractPdfDocumentBookmarks(await task.promise,{sourceSha256,onProgress,parserVersion:`pdfjs-${pdfjs.version}/pdf-classifier-v1`})}
 finally{await task.destroy()}
}

export async function extractPublicTextualPdfPreparationV1(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<1||bytes.length>publicBookSourceLimitV1('application/pdf',PDF_TEXT_PREPARATION_V1))throw Error('pdf_text_source_bound');
 const sourceSha256=createHash('sha256').update(bytes).digest('hex');
 const require=createRequire(new URL('../app/package.json',import.meta.url));
 const pdfjs=await import(pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);
 const parserVersion=`pdfjs-${pdfjs.version}/logical-text-preparation-v1`;
 const task=pdfjs.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,useSystemFonts:false,disableFontFace:true,stopAtErrors:true});let phase='pdf-document-open';
 try{
  const pdf=await task.promise,pages=[];phase='pdf-logical-page-projection';
  const projection=await projectTextualPdfPagesV1(pdf,{sourceSha256,parserVersion,maxOutputBytes:16777216,onPage:record=>{pages.push(record)}});
  const result={contract:PDF_TEXT_PREPARATION_V1,sourceSha256,parserVersion,pages,projection,complete:true,ocrPerformed:false,footnotesClassified:false,printedQuotesVerified:false,currentOriginalReady:false,independentAcceptance:false,queryAccepted:false};
  if(Buffer.byteLength(JSON.stringify(result))>16777216)throw Error('pdf_text_preparation_output_bound');return result;
 }catch(error){error.preparationPhase=phase;throw error;}finally{await task.destroy()}
}
// Explicit successor; old bookmarks and source-only preparation are not relabelled.
export async function extractPublicPdfTextAndBookmarksV1(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<1||bytes.length>publicBookSourceLimitV1('application/pdf',PDF_TEXT_AND_BOOKMARKS_V1))throw Error('pdf_text_source_bound');
 const sourceSha256=createHash('sha256').update(bytes).digest('hex'),require=createRequire(new URL('../app/package.json',import.meta.url));
 const pdfjs=await import(pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href),parserVersion=`pdfjs-${pdfjs.version}/pdf-text-bookmarks-v1`;
 const task=pdfjs.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,useSystemFonts:false,disableFontFace:true,stopAtErrors:true});
 try{
  const pdf=await task.promise,rows=[],headings=[],lowTextPageIndices=[];let outputBytes=0,visited=0;
  const reserve=v=>{outputBytes+=Buffer.byteLength(JSON.stringify(v))+1;if(outputBytes>MAX_OUTPUT)throw Error('extraction_output_bound')};
  const stack=(await pdf.getOutline()??[]).map(item=>({item,depth:0})).reverse();let invalidBookmarks=0;
  while(stack.length){const {item,depth}=stack.pop();if(++visited>100000||depth>128)throw Error('pdf_outline_bound');let pageIndex;
   try{const dest=typeof item.dest==='string'?await pdf.getDestination(item.dest):item.dest;if(item.title?.trim()&&Array.isArray(dest)&&dest.length){pageIndex=typeof dest[0]==='number'?dest[0]:await pdf.getPageIndex(dest[0]);if(!Number.isSafeInteger(pageIndex)||pageIndex<0||pageIndex>=pdf.numPages)pageIndex=undefined}}catch{pageIndex=undefined}
   if(item.title?.trim()&&pageIndex!==undefined){const h={value:item.title.trim(),pageIndex};reserve(h);headings.push(h)}else if(item.title?.trim()&&item.dest)invalidBookmarks++;
   for(let i=(item.items?.length??0)-1;i>=0;i--)stack.push({item:item.items[i],depth:depth+1});
  }
  const projection=await projectTextualPdfPagesV1(pdf,{sourceSha256,parserVersion,maxOutputBytes:MAX_OUTPUT,onPage:p=>{
   if(Array.from(p.text.replace(/\s/gu,'')).length<20)lowTextPageIndices.push(p.pageIndex);
   const row={text:p.text,pageIndex:p.pageIndex,pageNumber:p.pageNumber,volumeIndex:0,sourceSha256,textSha256:p.textSha256,runs:p.runs,offsetUnit:p.offsetUnit,readingOrder:p.readingOrder};reserve(row);rows.push(row);
  }});
  const scanned=lowTextPageIndices.length*5>=pdf.numPages*4;
  const result={contract:PDF_TEXT_AND_BOOKMARKS_V1,coverageMode:'text-and-headings',sourceSha256,parserVersion,rows,headings,projection,pdfClassification:{contract:PDF_CLASSIFICATION_CONTRACT,sourceSha256,parserVersion,pageCount:pdf.numPages,lowTextPages:lowTextPageIndices.length,kind:scanned?'scanned':'text',ocrPending:scanned,...(invalidBookmarks?{invalidBookmarks}:{})},coverage:{allPhysicalPagesProjected:true,pageCount:pdf.numPages,lowTextPageIndices,ocrPerformed:false,footnotesClassified:false,printedQuotesVerified:false,fullVisibleTextCoverage:false},complete:true};
  if(Buffer.byteLength(JSON.stringify(result))>MAX_OUTPUT)throw Error('extraction_output_bound');return result;
 }finally{await task.destroy()}
}