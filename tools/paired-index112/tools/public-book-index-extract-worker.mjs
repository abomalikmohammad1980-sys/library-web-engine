import {PDF_BOOKMARK_SOURCE64_V1,PDF_TEXT_AND_BOOKMARKS_V1} from '../alpha-publish/functions/api/_public-book-pdf-preparation-v1.js'
import {createHash} from 'node:crypto'
import {parentPort,workerData} from 'node:worker_threads'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
// No book bytes are received while the local PDF engine starts.
const incoming=workerData??new Promise(resolve=>process.once('message',resolve))
if(!parentPort&&process.argv[2]==='--prepare-bookmarks'){
 const {loadBookmarkParser}=await import('./public-book-index-pdf.mjs')
 await loadBookmarkParser()
 process.send({bookmarkParserReady:true})
}
const input=await incoming
const report=value=>parentPort?parentPort.postMessage(value):process.send(value)
try{
 const {bytes,map}=input,mime=String(input.mime).split(';',1)[0].trim().toLowerCase()
 let rows,headings=[],coverageMode='text-and-headings',textPageCount
 if(mime==='text/plain'){
  const {decodeUtf8Text,plainTextRows}=await import('../app/src/text_import.ts')
  const sourceText=decodeUtf8Text(bytes)
  // Rows carry no placeholders. Keep the size of a final run of blank leaves.
  const lastBreak=sourceText.lastIndexOf('\f')
  if(lastBreak>=0&&!sourceText.slice(lastBreak+1).trim()){
   textPageCount=1
   for(let i=0;i<=lastBreak;i++)if(sourceText.charCodeAt(i)===12)textPageCount++
  }
  rows=plainTextRows(sourceText).map(({text,index:paragraphIndex,pageIndex})=>({text,paragraphIndex,pageIndex,volumeIndex:0}))
 }else if(mime==='application/vnd.openxmlformats-officedocument.wordprocessingml.document'){
  // Use the same source ceiling as the bounded executor, not a 1 MiB
  // compressed-file limit that rejects ordinary books with embedded images.
  // safeWordUpload still enforces inflated XML, archive and expansion limits.
  if(bytes.length>20*1024*1024)throw Error('word_source_bound')
  // Load only this format's parsers inside the bounded worker.
  const {safeWordUpload}=await import('../deployment/cloudflare/functions/api/_word-upload-safety.js')
  const {wordVisiblePages113}=await import('./word-visible-pages113.mjs')
  const {extractFromDocx,alignWordParagraphIndices}=await import('../packages/ooxml-model/dist/index.js')
  if(!await safeWordUpload(new File([bytes],'source.docx')))throw Error('unsafe_word_archive')
  const claims166=[map?.nativeWordNotes,map?.nativeWordLines].filter(Boolean)
  const sha166=claims166.length?createHash('sha256').update(bytes).digest('hex'):null
  const verified166=input.signedVolume113!==true && map?.paragraphCount>=1000 && Array.isArray(map.paragraphs) && map.paragraphs.length===map.paragraphCount && Number.isSafeInteger(map.totalPages) && map.totalPages>0 && claims166.length>0 && claims166.every(v=>v.sourceSha256===sha166)
  const model=verified166?(await import('./word-index166.mjs')).indexBody166(bytes):extractFromDocx(bytes),paragraphs=model.paragraphs
  // Exclusion flags describe layout, not missing searchable content. An empty
  // field/picture is not text and must not reject an otherwise searchable book.
  if(paragraphs.some(p=>p.excluded&&p.text?.trim()))throw Error('word_structure_unsupported')
  let aligned
  if(map!==undefined&&map!==null){
   if(!Array.isArray(map.paragraphs)||!Number.isSafeInteger(map.totalPages)||map.totalPages<1||map.paragraphs.length!==map.paragraphCount)throw Error('invalid_word_map')
   const ids=new Set()
   for(const p of map.paragraphs){if(!p||typeof p.text!=='string'||!Number.isSafeInteger(p.paragraphIndex)||p.paragraphIndex<0||ids.has(p.paragraphIndex)||!Number.isSafeInteger(p.physicalPage)||p.physicalPage<1||p.physicalPage>map.totalPages)throw Error('invalid_word_map');ids.add(p.paragraphIndex)}
   aligned=alignWordParagraphIndices(model,map)
   if(!aligned){
    const {recoverWordMatch}=await import('./word-map-proof113.mjs')
    const recovery=recoverWordMatch(model,map,createHash('sha256').update(bytes).digest('hex'),input.signedVolume113===true)
    if(!recovery.indices)throw Object.assign(Error('word_map_source_mismatch'),{wordProof:recovery.diagnostic})
    aligned=recovery.indices
   }
  }
  // Browser imports have no authoritative page map; their valid paragraph
  // anchors remain searchable without fabricating a physical page number.
  const anchors=aligned&&map.nativeWordLines?wordVisiblePages113(map,createHash('sha256').update(bytes).digest('hex')):null
  const physical=index=>{const p=map.paragraphs[aligned[index]];return anchors?.get(p.paragraphIndex)??p.physicalPage}
  rows=paragraphs.flatMap((p,index)=>p.text?.trim()?[{text:p.text,paragraphIndex:p.index,volumeIndex:0,...(aligned?{pageIndex:physical(index)-1}:{})}]:[])
  headings=paragraphs.flatMap(p=>p.toc?.entry?.trim()?[{value:p.toc.entry,paragraphIndex:p.index}]:[])
  if(!headings.length)headings=paragraphs.flatMap(p=>p.outlineLevel>=0&&p.outlineLevel<=8&&p.outlineLevel!=null&&p.text.trim()?[{value:p.text,paragraphIndex:p.index}]:[])
  if(input.signedVolume113===true){
   if(!aligned)throw Error('missing_volume_map')
   // Reader packs address the signed Word map, which may number from zero.
   const keys=new Map(paragraphs.map((p,i)=>[p.index,map.paragraphs[aligned[i]]?.paragraphIndex]))
   for(const r of [...rows,...headings]){
    const key=keys.get(r.paragraphIndex)
    if(!Number.isSafeInteger(key)||key<0)throw Error('volume_paragraph_missing')
    r.wordMapParagraphIndex=key
   }
  }
 }else if(mime==='text/markdown'){
  let jsdom
  try{jsdom=createRequire(new URL('../package.json',import.meta.url))('jsdom')}
  catch{try{jsdom=createRequire(new URL('./public-book-index-runtime/package.json',import.meta.url))('jsdom')}catch{try{jsdom=createRequire(new URL('../.artifacts/ingestion-runtime/package.json',import.meta.url))('jsdom')}catch{throw Error('markdown_dom_runtime_required')}}}
  // No resources or runScripts option: imported HTML cannot fetch or execute.
  const dom=new jsdom.JSDOM('',{url:'https://isolated.invalid/'})
  try{
   globalThis.window=dom.window;globalThis.document=dom.window.document
   const {renderMarkdownPages}=await import('../app/src/markdown_render.ts')
   const {decodeUtf8Text}=await import('../app/src/text_import.ts')
   const rendered=renderMarkdownPages(decodeUtf8Text(bytes))
   try{
    const {renderedSearchText}=await import('./public-book-rendered-text.mjs')
    rows=rendered.pages.map((page,pageIndex)=>{page.querySelector('.reader__text-folio')?.remove();return {text:renderedSearchText(page),pageIndex,volumeIndex:0}}).filter(row=>row.text.trim())
    headings=rendered.toc.map(t=>({value:t.title,pageIndex:t.page-1,bookmark:t.bookmark}))
   }finally{for(const url of rendered.assetUrls)URL.revokeObjectURL(url)}
  }finally{dom.window.close()}
 }else if(mime==='application/epub+zip'){
  const {extractPublicEpub}=await import('./public-book-index-epub.mjs')
  ;({rows,headings,coverageMode}=extractPublicEpub(bytes))
 }else if(mime==='application/pdf'){
  let last=-Infinity
  const progress=page=>{
   if(parentPort||!input.measureBookmarkCPU||performance.now()-last<1000)return
   last=performance.now()
   const {user,system}=process.cpuUsage()
   report({bookmarkPage:page,cpuMs:Math.ceil((user+system)/1000)})
  }
  progress(-1)
  const pdfModule=await import('./public-book-index-pdf.mjs')
  const result=(input.extractionProfile===undefined||input.extractionProfile===PDF_BOOKMARK_SOURCE64_V1)?await pdfModule.extractPublicPdfBookmarks(new Uint8Array(bytes),progress):input.extractionProfile===PDF_TEXT_AND_BOOKMARKS_V1?await pdfModule.extractPublicPdfTextAndBookmarksV1(new Uint8Array(bytes)):input.extractionProfile==='khizana-textual-pdf-preparation/1'?await pdfModule.extractPublicTextualPdfPreparationV1(new Uint8Array(bytes)):(()=>{throw Error('pdf_preparation_profile')})()
  if(parentPort)parentPort.postMessage({result})
  else await new Promise((resolve,reject)=>process.send({result},error=>error?reject(error):resolve()))
  process.exit(0)
 }else if(['application/octet-stream','application/x-bok','application/x-shamela-bok'].includes(mime)){
  const {parseBok}=await import('../app/src/bok_import.ts')
  const parsed=parseBok(bytes,'source.bok')
  rows=parsed.pages.map((p,pageIndex)=>({text:p.text,pageIndex,pageId:p.id,pageLabel:String(p.page),partLabel:String(p.part),volumeIndex:0}))
  const pages=new Map(rows.map(p=>[p.pageId,p]))
  headings=parsed.toc.map(t=>{const p=pages.get(t.id);return {value:t.title,...(p?{pageIndex:p.pageIndex,pageLabel:p.pageLabel,partLabel:p.partLabel}:{})}})
 }else throw Error('unsupported_source_format')
 if(rows.length>100000||headings.length>100000)throw Error('extraction_row_bound')
 const result={rows,headings,coverageMode,...(textPageCount?{textPageCount}:{})}
 if(Buffer.byteLength(JSON.stringify(result))>16*1024*1024)throw Error('extraction_output_bound')
 report({result})
}catch(error){
 const code=/^[a-z][a-z0-9_]{0,79}$/.test(error.message)?error.message:'source_parse_failed';
 if(input.extractionProfile==='khizana-textual-pdf-preparation/1'){
  const message=String(error.message??''),name=String(error.name??'Error');
  report({error:code,diagnostic:{contract:'khizana-textual-pdf-preparation-failure-diagnostic/1',phase:['pdf-document-open','pdf-logical-page-projection'].includes(error.preparationPhase)?error.preparationPhase:'pdf-runtime-or-worker',exceptionName:/^[A-Za-z][A-Za-z0-9]{0,63}$/.test(name)?name:'Error',messageSha256:createHash('sha256').update(message).digest('hex'),messageBytes:Buffer.byteLength(message),rawMessageDisclosed:false,accepted:false}});
 }else if(code==='word_map_source_mismatch'&&error.wordProof)report({error:code,wordProof:error.wordProof});else report({error:code});
}
