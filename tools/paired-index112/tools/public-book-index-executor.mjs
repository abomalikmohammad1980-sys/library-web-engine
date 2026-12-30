import {validatePdfTextAndBookmarksExtractionV1} from '../alpha-publish/functions/api/_public-book-pdf-text-and-bookmarks-v1.js'
import {WORD_MAP_MAX_BYTES_V1} from '../alpha-publish/functions/api/_word-bundle.js'
import {publicBookSourceLimitV1,PDF_TEXT_PREPARATION_V1,PDF_BOOKMARK_SOURCE64_V1,PDF_TEXT_AND_BOOKMARKS_V1,assertPublicPdfSourceProfileGateV1} from '../alpha-publish/functions/api/_public-book-pdf-preparation-v1.js'
// Bounded Node extraction shared by isolated tests and the dedicated-token runner.
import {Worker} from 'node:worker_threads'
import {fork} from 'node:child_process'
import {createHash} from 'node:crypto'
import {checkpointPublicBookIndex,activatePublicBookIndex,failPublicBookIndex} from '../alpha-publish/functions/api/_public-book-index-jobs.js'
import {validatePdfClassification,attestPdfClassification} from '../alpha-publish/functions/api/_public-book-pdf-policy.js'
import {preparePublicBookSearch} from '../alpha-publish/functions/api/_public-book-search.js'
import {attestPublicBookExtraction} from '../alpha-publish/functions/api/_public-book-event-outbox.js'
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
async function readBounded(r2,key,limit){
 let object
 try{object=await r2.get(key)}catch{throw Error('source_unavailable')}
 if(!object?.body)throw Error('source_unavailable')
 if(!Number.isSafeInteger(object.size)||object.size<1||object.size>limit)throw Error('source_size_bound')
 const reader=object.body.getReader(),chunks=[];let size=0
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit||size>object.size)throw Error('source_size_bound');chunks.push(value)}}finally{await reader.cancel().catch(()=>{})}
 if(size!==object.size)throw Error('source_size_mismatch')
 return Buffer.concat(chunks,size)
}
export function extractPublicBookBounded(input,options={}){
 const {timeoutMs=30000}=options
 if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000)throw Error('invalid_extraction_timeout')
 const sourceProfile=input?.extractionProfile??(input?.mime==='application/pdf'?PDF_BOOKMARK_SOURCE64_V1:undefined)
 if(!(input?.bytes instanceof Uint8Array)||!input.bytes.length||input.bytes.length>publicBookSourceLimitV1(input.mime,sourceProfile))throw Error('source_size_bound')
 if(input.map!==undefined&&Buffer.byteLength(JSON.stringify(input.map))>WORD_MAP_MAX_BYTES_V1)throw Error('word_map_size_bound')
 return new Promise((resolve,reject)=>{
  // PDF.js may load a native canvas dependency. Isolate it in a process so a
  // native teardown fault cannot kill the scheduler or another book's parser.
  const pdf=String(input.mime).split(';',1)[0].trim().toLowerCase()==='application/pdf'
  const bookmarks=pdf&&options.timeoutMs===undefined&&sourceProfile===PDF_BOOKMARK_SOURCE64_V1
  const worker=pdf?fork(new URL('./public-book-index-extract-worker.mjs',import.meta.url),bookmarks?['--prepare-bookmarks']:[],{execArgv:['--max-old-space-size=256',...(input.extractionProfile===PDF_TEXT_AND_BOOKMARKS_V1?['--max-semi-space-size=4']:[])],env:{},serialization:'advanced',windowsHide:true,stdio:['ignore','ignore','ignore','ipc']}):new Worker(new URL('./public-book-index-extract-worker.mjs',import.meta.url),{workerData:input,execArgv:[],env:{},resourceLimits:{maxOldGenerationSizeMb:256,maxYoungGenerationSizeMb:32}})
  let done=false
  let timer
  const finish=(error,result)=>{if(done)return;done=true;clearTimeout(timer);clearTimeout(hardLimit);if(pdf)worker.kill();else void worker.terminate();error?reject(error):resolve(result)}
  // A heavily contended machine can spend most of the elapsed interval waiting for CPU.
  // Keep caller deadlines strict. Only measured jobs and progressing PDF bookmarks can use spare wall time.
  const mime=String(input.mime).split(';',1)[0].trim().toLowerCase()
  const measured=options.timeoutMs===undefined&&typeof worker.cpuUsage==='function'&&
   (mime==='application/epub+zip'||(!!input.map&&mime==='application/vnd.openxmlformats-officedocument.wordprocessingml.document'))
  const expire=()=>finish(Error('extraction_timeout'))
  const hardLimit=setTimeout(expire,measured||bookmarks?timeoutMs*4:timeoutMs)
  let lastPage=-2,used=0
  let sent=false
  const send=()=>{
   sent=true
   worker.send({...input,measureBookmarkCPU:bookmarks},error=>{if(error)finish(Error('extraction_worker_failed'))})
  }
  async function checkBudget(){
   if(done)return
   try{
    const {user,system}=await worker.cpuUsage()
    if(done)return
    const left=timeoutMs-Math.ceil((user+system)/1000)
    if(!(left>0&&left<=timeoutMs))return expire()
    timer=setTimeout(checkBudget,left)
   }catch{if(!done)expire()}
  }
  if(measured)timer=setTimeout(checkBudget,timeoutMs)
  worker.on('message',message=>{
   if(done)return
   if(bookmarks&&!sent){
    if(message.bookmarkParserReady!==true)return finish(Error('extraction_worker_failed'))
    timer=setTimeout(expire,timeoutMs)
    send()
    return
   }
   if(bookmarks&&message.bookmarkPage!==undefined){
    const {bookmarkPage,cpuMs}=message
    if(!Number.isSafeInteger(bookmarkPage)||bookmarkPage<=lastPage||!Number.isSafeInteger(cpuMs)||cpuMs<used||cpuMs>=timeoutMs)return expire()
    lastPage=bookmarkPage;used=cpuMs
    clearTimeout(timer);timer=setTimeout(expire,timeoutMs-used)
    return
   }
   const error=message.error?Error(message.error):null;
   if(error?.message==='word_map_source_mismatch'&&message.wordProof){
    const {sourceCount,mapCount,firstOff,sourceTextCount,mapTextCount,flags,sourceAt,mapAt,mapExtra,sourceExtra,mapBlank,sourceBlank,sourceBreaks,mapControls,kind,images,table,layout}=message.wordProof
    if([sourceCount,mapCount,firstOff,sourceTextCount,mapTextCount,flags,sourceAt,mapAt,mapExtra,sourceExtra,mapBlank,sourceBlank,sourceBreaks,mapControls,kind,images,table,layout].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000))
     error.wordProof=Object.freeze({sourceCount,mapCount,firstOff,sourceTextCount,mapTextCount,flags,sourceAt,mapAt,mapExtra,sourceExtra,mapBlank,sourceBlank,sourceBreaks,mapControls,kind,images,table,layout})
   }
   if(error&&input.extractionProfile===PDF_TEXT_PREPARATION_V1&&message.diagnostic?.contract==='khizana-textual-pdf-preparation-failure-diagnostic/1')error.preparationDiagnostic=Object.freeze({...message.diagnostic});finish(error,message.result)})
  worker.once('error',()=>finish(Error('extraction_worker_failed')))
  worker.once('exit',()=>{if(!done)finish(Error('extraction_worker_failed'))})
  if(pdf&&!bookmarks)send()
 })
}
export async function executePublicBookIndex({db,r2,job,env={},now=()=>Math.floor(Date.now()/1000),localLexical,extractionProfile}){
 const fence=async()=>{if(!await checkpointPublicBookIndex(db,job,now(),job.checkpoint))throw Error('publication_changed')}
 // Profile is an owned, explicitly enabled source bound; bookmarks coverage stays v1.
 const validateSourceProfile=()=>{assertPublicPdfSourceProfileGateV1(env,extractionProfile);if(extractionProfile!==undefined&&![PDF_BOOKMARK_SOURCE64_V1,PDF_TEXT_AND_BOOKMARKS_V1].includes(extractionProfile))throw Error('pdf_text_preparation_source_only');return publicBookSourceLimitV1(job.source.mime_type,extractionProfile)}

 const sourceLimit=validateSourceProfile(),isPdfText=extractionProfile===PDF_TEXT_AND_BOOKMARKS_V1;if(isPdfText&&job.source.mime_type!=='application/pdf')throw Error('invalid_pdf_text_mime')
 try{
  await fence()
  const assets=await db.prepare("SELECT COUNT(*) n FROM user_book_assets WHERE book_id=?1 AND kind='volume'").bind(job.book_id).first()
  if(Number(assets?.n)>0)throw Error('multipart_adapter_required')
  const bytes=await readBounded(r2,job.source.object_key,sourceLimit)
  if(bytes.length!==job.source.byte_length)throw Error('source_size_mismatch')
  const sourceSha256=digest(bytes)
  let map
  if(job.source.mime_type==='application/vnd.openxmlformats-officedocument.wordprocessingml.document'){
   const bundle=await db.prepare('SELECT manifest_json,object_key,sha256,byte_length FROM user_book_word_bundles WHERE book_id=?1').bind(job.book_id).first()
   if(bundle){
   const manifest=JSON.parse(bundle.manifest_json)
   if(manifest.contract!=='khizana-word-bundle/1'||manifest.sourceSha256!==sourceSha256||manifest.mapSha256!==bundle.sha256)throw Error('word_bundle_source_mismatch')
   const mapBytes=await readBounded(r2,bundle.object_key,WORD_MAP_MAX_BYTES_V1)
   if(mapBytes.length!==bundle.byte_length||digest(mapBytes)!==bundle.sha256)throw Error('word_map_digest_mismatch')
   map=JSON.parse(mapBytes.toString('utf8'))
   if(map.totalPages!==manifest.totalPages)throw Error('word_map_source_mismatch')
   }
  }
  await fence()
  let extracted=await extractPublicBookBounded({mime:job.source.mime_type,bytes:new Uint8Array(bytes),map,extractionProfile,PDF_TEXT_INDEXING:env.PDF_TEXT_INDEXING})
  if(isPdfText)extracted=await validatePdfTextAndBookmarksExtractionV1(extracted,{env,profile:extractionProfile,sourceSha256});if(extracted.pdfClassification)validatePdfClassification(extracted.pdfClassification,sourceSha256,extractionProfile)
  const parserVersion=isPdfText?'bounded-account-pdf-v2':'bounded-account-v1',artifactVersion=isPdfText?'2':'1'
  await fence()
  const payload=Buffer.from(JSON.stringify({...extracted,contract:'public-book-index/'+artifactVersion,...(isPdfText?{extractionProfile,extractionParserVersion:extracted.parserVersion}:{} ),bookId:job.book_id,generation:job.generation,sourceSha256,parserVersion,title:job.source.title,author:job.source.author}))
  if(payload.length>16*1024*1024)throw Error('extraction_output_bound')
  const manifestSha256=digest(payload),artifactKey=`public-book-index/v${artifactVersion}/${manifestSha256}.json`
  try{await r2.put(artifactKey,payload,{httpMetadata:{contentType:'application/json'}})}catch{throw Error('storage_unavailable')}
  if(digest(await readBounded(r2,artifactKey,16*1024*1024))!==manifestSha256)throw Error('artifact_digest_mismatch')
  // Detect a same-key replacement, not merely a changed metadata generation.
  if(digest(await readBounded(r2,job.source.object_key,sourceLimit))!==sourceSha256)throw Error('source_changed')
  await fence()
  if(extracted.pdfClassification&&!await attestPdfClassification(db,job,now(),extracted.pdfClassification,sourceSha256,extractionProfile))throw Error('publication_changed')
  const checkpoint=Math.max(1,job.checkpoint)
  if(!await checkpointPublicBookIndex(db,job,now(),checkpoint))throw Error('publication_changed')
  const receipt={manifestSha256,sourceSha256,artifactKey,parserVersion,coverageMode:extracted.coverageMode,complete:true,checkpoint,...(isPdfText?{extractionProfile}:{})}
  if(!await activatePublicBookIndex(db,job,now(),receipt,env))throw Error('publication_changed')
  let lexical
  if(env.PUBLIC_BOOK_LEXICAL_LOCAL_ENABLED==='true'){
   // Local acceptance is independent of the already activated exact index.
   // Its failure must not mark the publication job as failed or delete assets.
   try{const {integratePublicBookLexicalLocally}=await import('./public-book-lexical-local-integration.mjs');lexical=await integratePublicBookLexicalLocally({bytes:payload,env,readCurrent:localLexical?.readCurrent})}
   catch{lexical={enabled:true,accepted:false,error:'public_lexical_local_integration_failed'}}
  }
  return {ready:true,...receipt,...(lexical?{localLexical:lexical}:{})}
 }catch(error){
  const code=/^[a-z][a-z0-9_]{0,79}$/.test(error.message)?error.message:'source_parse_failed'
  const transient=['source_unavailable','storage_unavailable','artifact_digest_mismatch','extraction_timeout','extraction_worker_failed','ocr_required'].includes(code)
  await failPublicBookIndex(db,job,now(),code,{permanent:!transient})
  return {ready:false,error:code}
 }
}

// Offline preparation only: no gateway completion, R2 upload, SQL mutation or job activation.
// Caller must own the pinned raw file/receipt, fresh BOTH3GiB native window and
// full before/after source/code/rights closure. This function grants no authority.
export async function preparePublicTextualPdfLocallyV1({bytes,sourceObservation,rawReceiptSha256}){
 if(sourceObservation?.contract!=='khizana-approved-published-failed-pdf-raw-observation/1'||sourceObservation.currentOriginalReady!==false||sourceObservation.currentJobState!=='failed'||sourceObservation.cloudWrites!==0||!Number.isSafeInteger(sourceObservation.generation)||sourceObservation.generation<1||!Number.isSafeInteger(sourceObservation.reviewVersion)||sourceObservation.reviewVersion<1||!/^[a-f0-9]{64}$/.test(rawReceiptSha256??'')||!(bytes instanceof Uint8Array)||bytes.length!==sourceObservation.sourceBytes||digest(bytes)!==sourceObservation.actualSourceSha256)throw Error('pdf_local_raw_observation_binding');
 try{
  const projection=await extractPublicBookBounded({mime:'application/pdf',bytes,extractionProfile:PDF_TEXT_PREPARATION_V1});
  if(projection.contract!==PDF_TEXT_PREPARATION_V1||projection.sourceSha256!==sourceObservation.actualSourceSha256||projection.complete!==true)throw Error('pdf_local_projection_binding');
  return Object.freeze({...projection,sourceObservation,rawReceiptSha256,currentOriginalReady:false,independentAcceptance:false,queryAccepted:false,cloudWrites:0});
 }catch(error){error.preparationFailureReceipt=Object.freeze({contract:'khizana-textual-pdf-preparation-attempt-failure/1',bookId:sourceObservation.bookId,generation:sourceObservation.generation,reviewVersion:sourceObservation.reviewVersion,sourceSha256:sourceObservation.actualSourceSha256,rawReceiptSha256,errorCode:error.message,diagnostic:error.preparationDiagnostic??null,independentAcceptance:false,currentOriginalReady:false,queryAccepted:false,cloudWrites:0});throw error;}
}
