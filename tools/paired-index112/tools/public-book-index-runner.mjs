import {extractVolumes113} from './word-volumes113.mjs'
import {PDF_BOOKMARK_SOURCE64_V1,PDF_TEXT_AND_BOOKMARKS_V1,publicBookSourceLimitV1,assertPublicPdfSourceProfileGateV1} from '../alpha-publish/functions/api/_public-book-pdf-preparation-v1.js'
import {WORD_MAP_MAX_BYTES_V1} from '../alpha-publish/functions/api/_word-bundle.js'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {extractPublicBookBounded} from './public-book-index-executor.mjs'
const ORIGINS=new Set(['https://khzanah.com','https://khizana-bok-acceptance-20260917.pages.dev'])
const gatewayErrors=new Set(['source_size_bound','source_size_mismatch','word_bundle_source_mismatch','word_map_source_mismatch','not_found','method_not_allowed','invalid_operation','invalid_error','lease_expired','word_map_required','source_changed','search_staging_incomplete','ingestion_operation_failed','ingestion_input_failed','ingestion_claim_failed','ingestion_lease_failed','ingestion_source_failed','ingestion_map_failed','ingestion_validate_failed','ingestion_store_failed','ingestion_verify_failed','ingestion_search_failed','ingestion_checkpoint_failed','ingestion_activate_failed'])
const runtimeErrors=new Set(['ingestion_not_accepted','ingestion_credentials_missing','ingestion_origin_forbidden','invalid_index_target','ingestion_run_bound_invalid','target_claim_mismatch','ingestion_response_bound','ingestion_batch_deadline','ingestion_pdf_profile_invalid'])
const gatewayOps=new Set(['epub-window','pair-check','pair-read','pair-next','pair-progress','pair-finish','claim','source','map','complete','fail','unknown'])
/** Final diagnostics are reconstructed from fixed tokens; arbitrary messages,
 * URLs, response bodies, exception stacks and credential values never escape. */
export function ingestionFailureCode(error){
 let value
 try{value=error?.message}catch{return 'unclassified_failure'}
 if(typeof value!=='string'||value.length>160)return 'unclassified_failure'
 if(runtimeErrors.has(value))return value
 const http=/^gateway_([a-z]+)_([1-5][0-9]{2})_([a-z_]+)$/.exec(value)
 if(http&&gatewayOps.has(http[1])&&(http[3]==='unknown'||gatewayErrors.has(http[3])))return `gateway_${http[1]}_${http[2]}_${http[3]}`
 const transport=/^gateway_([a-z]+)_(transport_failed|transport_timeout|invalid_response)$/.exec(value)
 if(transport&&gatewayOps.has(transport[1]))return `gateway_${transport[1]}_${transport[2]}`
 return 'unclassified_failure'
}
export function ingestionRuntimeConfig(env){
 if(env.PUBLIC_BOOK_INGESTION_ENABLED!=='true'||env.PUBLIC_BOOK_INGESTION_ACCEPTED!=='true')throw Error('ingestion_not_accepted')
 if(!/^[A-Za-z0-9_-]{32,128}$/.test(env.PUBLIC_BOOK_INDEX_RUNNER_TOKEN??''))throw Error('ingestion_credentials_missing')
 const origin=env.PUBLIC_BOOK_INDEX_GATEWAY_ORIGIN??'https://khzanah.com'
 if(!ORIGINS.has(origin))throw Error('ingestion_origin_forbidden')
 let target
 if(env.PUBLIC_BOOK_TARGET_ID!==undefined||env.PUBLIC_BOOK_TARGET_VERSION!==undefined){
  if(typeof env.PUBLIC_BOOK_TARGET_ID!=='string'||!env.PUBLIC_BOOK_TARGET_ID||env.PUBLIC_BOOK_TARGET_ID.length>200||! /^[1-9][0-9]*$/.test(env.PUBLIC_BOOK_TARGET_VERSION??'')||!Number.isSafeInteger(Number(env.PUBLIC_BOOK_TARGET_VERSION)))throw Error('invalid_index_target')
  target={bookId:env.PUBLIC_BOOK_TARGET_ID,contentVersion:Number(env.PUBLIC_BOOK_TARGET_VERSION)}
 }
 const extractionProfile=env.PUBLIC_BOOK_INDEX_PDF_SOURCE_PROFILE
 if(extractionProfile!==undefined){if(![PDF_BOOKMARK_SOURCE64_V1,PDF_TEXT_AND_BOOKMARKS_V1].includes(extractionProfile))throw Error('ingestion_pdf_profile_invalid');try{assertPublicPdfSourceProfileGateV1(env,extractionProfile)}catch{throw Error('ingestion_pdf_profile_invalid')}}
 return {token:env.PUBLIC_BOOK_INDEX_RUNNER_TOKEN,origin,...(target?{target}:{}),...(extractionProfile===undefined?{}:{extractionProfile})}
}
// Retry only operations safe to repeat for the same publication and lease.
// A lost claim or final acknowledgement must be reconciled by the queue.
const replayable=new Set(['pair-check','pair-read','pair-progress'])
// Only repeat reads tied to exactly one book, content version and active claim.
const targetedRead166=input=>{
 const target=input?.target,lease=input?.lease
 return (input?.op==='source'||input?.op==='map')&&typeof target?.bookId==='string'&&target.bookId.length>0&&
   target.bookId===lease?.book_id&&Number.isSafeInteger(target.contentVersion)&&target.contentVersion>0&&
   Number.isSafeInteger(lease.generation)&&lease.generation>0&&typeof lease.lease_token==='string'&&
   /^[A-Za-z0-9_-]{16,128}$/.test(lease.lease_token)
}
const transientPairFailure=(op,error)=>{
 const prefix='gateway_'+op+'_'
 const code=error?.message
 return typeof code==='string'&&code.startsWith(prefix)&&
  /^(?:transport_failed|transport_timeout|(?:408|429|500|502|503|504|520|522|524)_[a-z_]+)$/.test(code.slice(prefix.length))
}
export function ingestionGateway(config,fetcher=fetch,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 const origin=config.origin??'https://khzanah.com'
 if(!ORIGINS.has(origin))throw Error('ingestion_origin_forbidden')
 const attempt=async(input,binary=false)=>{
  const op=gatewayOps.has(input.op)?input.op:'unknown'
  if(input.extractionProfile!==undefined&&(![PDF_BOOKMARK_SOURCE64_V1,PDF_TEXT_AND_BOOKMARKS_V1].includes(input.extractionProfile)||input.extractionProfile!==config.extractionProfile||!['source','complete'].includes(op)))throw Error('ingestion_pdf_profile_invalid')
  let response
  try{response=await fetcher(`${origin}/api/internal/public-book-index`,{method:'POST',headers:{Authorization:`Bearer ${config.token}`,'Content-Type':'application/json'},body:JSON.stringify(input),redirect:'error',signal:AbortSignal.timeout(45000)})}
  catch(error){throw Error(`gateway_${op}_${error?.name==='TimeoutError'||error?.name==='AbortError'?'transport_timeout':'transport_failed'}`)}
  if(!response.ok){
   let reason='unknown',size=0;const chunks=[],reader=response.body?.getReader()
   if(reader)try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048)break;chunks.push(value)}if(size<=2048){const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(gatewayErrors.has(value?.error))reason=value.error}}catch{}finally{await reader.cancel().catch(()=>{})}
   throw Error(`gateway_${op}_${response.status}_${reason}`)
  }
  const responseLimit=op==='pair-read'?(input.kind==='pdf'?268435456:100663296):op==='map'?WORD_MAP_MAX_BYTES_V1:op==='source'?64*1024*1024:20*1024*1024
  const reader=response.body.getReader(),chunks=[];let size=0
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>responseLimit)throw Error('ingestion_response_bound');chunks.push(value)}}catch(error){
   if(!(replayable.has(op)||targetedRead166(input))||error?.message==='ingestion_response_bound')throw error
   throw Error(`gateway_${op}_transport_failed`)
  }finally{await reader.cancel().catch(()=>{})}
  const bytes=Buffer.concat(chunks,size)
  if(binary)return {bytes,sourceSha256:response.headers.get('X-Source-Sha256'),...(op==='map'?{mapSha256:response.headers.get('X-Map-Sha256'),mapTotalPages:response.headers.get('X-Map-Total-Pages')}:{})}
  try{return JSON.parse(bytes.toString('utf8'))}catch{throw Error(`gateway_${op}_invalid_response`)}
 }
 return async(input,binary=false)=>{
  const op=input.op
  const read=targetedRead166(input),started=Date.now()
  if(!read&&!replayable.has(op))return attempt(input,binary)
  const frozen=structuredClone(input)
  for(let retry=0;;retry++){
   try{return await attempt(frozen,binary)}
   catch(error){
    const temporary=read&&['ingestion_operation_failed','ingestion_source_failed','ingestion_lease_failed'].some(reason=>error?.message==='gateway_'+op+'_422_'+reason)
    if(retry>=2||(read&&Date.now()-started>=45000)||(!temporary&&!transientPairFailure(op,error)))throw error
    await sleep((error.message.includes('_429_')?5000:700)*(retry+1))
   }
  }
 }
}
export async function drainPublicBookIndex({gateway,maxJobs=5,maxSeconds=240,now=()=>Math.floor(Date.now()/1000),extract=extractPublicBookBounded,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),target,onReady,extractionProfile,buildEpubWindow129,pairOptions=process.env.PUBLIC_READER_PAIRS_113==='true'?{}:null}){
 if(extractionProfile!==undefined&&![PDF_BOOKMARK_SOURCE64_V1,PDF_TEXT_AND_BOOKMARKS_V1].includes(extractionProfile))throw Error('ingestion_pdf_profile_invalid')
 if(target!==undefined){
  if(!target||typeof target.bookId!=='string'||!target.bookId||target.bookId.length>200||!Number.isSafeInteger(target.contentVersion)||target.contentVersion<1)throw Error('invalid_index_target')
  const send=gateway;gateway=(input,binary)=>send({...input,target},binary);maxJobs=1
 }
 if(!Number.isSafeInteger(maxJobs)||maxJobs<1||maxJobs>20||!Number.isSafeInteger(maxSeconds)||maxSeconds<1||maxSeconds>600)throw Error('ingestion_run_bound_invalid')
 const deadline=now()+maxSeconds,summary={claimed:0,ready:0,failed:0}
 while(summary.claimed<maxJobs&&now()<deadline){
  const claimed=await gateway({op:'claim'})
  if(claimed.skipped){summary.claimed++;summary.failed++;continue}
  const job=claimed.job;if(!job)break
  if(target&&(job.book_id!==target.bookId||job.target?.contentVersion!==target.contentVersion))throw Error('target_claim_mismatch')
  summary.claimed++
  const lease={book_id:job.book_id,generation:job.generation,lease_token:job.lease_token}
  try{
   const profile=job.mime==='application/pdf'&&extractionProfile!==undefined?{extractionProfile}:{} 
   let source,extracted
   // Archive jobs receive only the original checksum. Never download or unpack a container.
   const archive81=["application/gzip","application/vnd.ms-cab-compressed","application/vnd.rar","application/x-7z-compressed","application/x-archive","application/x-arj","application/x-bzip2","application/x-compress","application/x-cpio","application/x-lz4","application/x-lzh-compressed","application/x-lzip","application/x-lzma","application/x-lzop","application/x-ms-wim","application/x-tar","application/x-xar","application/x-xz","application/zip","application/zstd"].includes(job.mime)
   if(archive81!==(job.requiredCoverage==='metadata-only')||archive81&&job.volumes113)throw Error('source_digest_mismatch')
   if(archive81){
    source=await gateway({op:'source',lease})
    if(source?.coverageMode!=='metadata-only'||!/^[a-f0-9]{64}$/.test(source.sourceSha256??''))throw Error('source_digest_mismatch')
    extracted={coverageMode:'metadata-only',rows:[],headings:[]}
   }else if(job.volumes113){
    source={sourceSha256:job.volumes113.parts[0].sourceSha256}
    extracted=await extractVolumes113({job,lease,gateway,extract})
   }else{
   source=await gateway({op:'source',lease,...profile},true)
   if(createHash('sha256').update(source.bytes).digest('hex')!==source.sourceSha256)throw Error('source_digest_mismatch')
   let map
   if(job.mime==='application/vnd.openxmlformats-officedocument.wordprocessingml.document'){
    const result=await gateway({op:'map',lease},true)
    if(result.sourceSha256!==source.sourceSha256)throw Error('source_changed')
    if(result.mapSha256&&createHash('sha256').update(result.bytes).digest('hex')!==result.mapSha256)throw Error('word_map_digest_mismatch')
    map=JSON.parse(result.bytes.toString('utf8'))
    if(result.mapTotalPages&&map?.totalPages!==Number(result.mapTotalPages))throw Error('word_map_source_mismatch')
   }
   extracted=await extract({mime:job.mime,bytes:new Uint8Array(source.bytes),map,...profile,...(job.requiredCoverage==='pdf-native-text'?{PDF_TEXT_INDEXING:'true'}:{})})
   }
   if(extracted.reason==='ocr_required')throw Error('ocr_required')
   // Prepare formatted EPUB pages on the current lease before activation.
   if(typeof buildEpubWindow129==='function' && target && job.mime==='application/epub+zip' &&
       !job.volumes113 && source.bytes?.length && extracted.coverageMode==='text-and-headings'){
    summary.display??={staged:0,skipped:0}
    try{
     const seed={op:'epub-window',lease,sourceSha256:source.sourceSha256}
     const route=await gateway(seed)
     if(route?.bookId!==job.book_id||route.sourceSha256!==source.sourceSha256||
        !Number.isSafeInteger(route.publicationVersion)||route.publicationVersion<1)throw Error('epub_target_changed')
     const {manifest,pages}=await buildEpubWindow129(Object.freeze({...route,sourceFormat:'epub',chapters:extracted.rows.length}),new Uint8Array(source.bytes))
     const m=JSON.parse(Buffer.from(manifest).toString('utf8'))
     const hash=b=>createHash('sha256').update(b).digest('hex')
     if(!pages.length||pages.length>9437184||m.sourceSha256!==route.sourceSha256||m.bookId!==route.bookId||
        m.publicationVersion!==route.publicationVersion||m.totalPages!==extracted.rows.length||
        m.packSha256!==hash(pages)||m.packBytes!==pages.length)throw Error('epub_pack_invalid')
     const request={...seed,manifest:m,data:Buffer.from(pages).toString('base64')}
     if(Buffer.byteLength(JSON.stringify({...request,target}))>16777216)throw Error('epub_request_bound')
     const receipt=await gateway(request)
     if(receipt?.ok!==true||receipt.sourceSha256!==route.sourceSha256||receipt.publicationVersion!==route.publicationVersion||
        receipt.packSha256!==m.packSha256||receipt.manifestSha256!==hash(JSON.stringify(m)))throw Error('epub_staging_incomplete')
     summary.display.staged++
    }catch{summary.display.skipped++}
   }
   let result,stages=0,completeRetries=0
   do{
    if(now()>=deadline||stages++>=250)throw Error('ingestion_batch_deadline')
    // A generic completion failure does not prove that extraction failed.
    // Reuse this exact lease, generation and artifact. Never retry source/identity errors.
    try{
     result=await gateway({op:'complete',lease,sourceSha256:source.sourceSha256,extracted,...(job.volumes113?{sourceSetSha256:job.volumes113.sourceSetSha256}:{}),...profile})
    }catch(error){
     if(error?.message!=='gateway_complete_422_ingestion_operation_failed'||completeRetries>=2)throw error
     const delay=[1500,4500][completeRetries++]
     if(now()+Math.ceil(delay/1000)>=deadline)throw error
     await pause(delay)
     result={pending:true}
    }
   }while(result.pending===true)
   if(!result.ok)throw Error('activation_rejected')
   summary.ready++
   if(onReady){
    summary.lexical??={prepared:0,failed:0}
    // Supplemental preparation cannot fail an already activated original job.
    try{await onReady(job);summary.lexical.prepared++}catch{summary.lexical.failed++}
   }
  }catch(error){
   summary.failed++
   const code=/^[a-z][a-z0-9_]{0,79}$/.test(error?.message??'')?error.message:'extraction_failed'
   if(target&&code==='word_map_source_mismatch'&&error.wordProof){
    const {sourceCount,mapCount,firstOff,sourceTextCount,mapTextCount,flags,sourceAt,mapAt,mapExtra,sourceExtra,mapBlank,sourceBlank,sourceBreaks,mapControls,kind,images,table,layout}=error.wordProof
    if([sourceCount,mapCount,firstOff,sourceTextCount,mapTextCount,flags,sourceAt,mapAt,mapExtra,sourceExtra,mapBlank,sourceBlank,sourceBreaks,mapControls,kind,images,table,layout].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000))
     summary.wordMapDiagnostic={sourceCount,mapCount,firstOff,sourceTextCount,mapTextCount,flags,sourceAt,mapAt,mapExtra,sourceExtra,mapBlank,sourceBlank,sourceBreaks,mapControls,kind,images,table,layout}
   }
   await gateway({op:'fail',lease,code}).catch(()=>{})
  }
 }
 if(target&&pairOptions&&summary.failed===0){
  // Retry already indexed targets without extracting the same source again.
  const {runAutomaticPairs113}=await import('./automatic-pairs113.mjs')
  summary.pairs=await runAutomaticPairs113(gateway,pairOptions)
 }
 return summary
}
export const ingestionExitCode=result=>result.failed>0||result.pairs?.retry||result.pairs?.more?2:0
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 Promise.resolve().then(()=>{const config=ingestionRuntimeConfig(process.env);return drainPublicBookIndex({gateway:ingestionGateway(config),target:config.target,extractionProfile:config.extractionProfile,buildEpubWindow129:process.env.EPUB_WINDOW_PREPARE_129==='true'?async(route,bytes)=>(await import('./image-conversion129/lease-producer129.mjs')).buildEpubWindow129(route,bytes):undefined,maxJobs:process.env.PUBLIC_BOOK_INDEX_MAX_JOBS===undefined?5:Number(process.env.PUBLIC_BOOK_INDEX_MAX_JOBS)})}).then(result=>{console.log(JSON.stringify(result));process.exitCode=ingestionExitCode(result)}).catch(error=>{console.error(JSON.stringify({error:'ingestion_run_failed',code:ingestionFailureCode(error)}));process.exitCode=1})
}

