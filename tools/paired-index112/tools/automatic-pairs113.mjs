import {gzipSync,gunzipSync} from 'node:zlib'
import {confirmSupplement113} from './edition-supplement113.mjs'
import {visibleWordPages113} from './word-fragments113.mjs'
import {volumePages113} from './word-volumes113.mjs'
import align from './edition-anchors113.cjs'
import ordered from './edition-ordered113.cjs'
import {contentsScans113,movedContents113} from './edition-contents113.mjs'
import {mkdtemp,writeFile,readFile,unlink,rmdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {createHash} from 'node:crypto'
const run=promisify(execFile)
export async function readScan(bytes,indices,detail=false,remainingMs=1300000,reference){
 const dir=await mkdtemp(join(tmpdir(),'kh-reader-'))
 const a=join(dir,'book.pdf'),b=join(dir,'lines.jsonl'),c=join(dir,'indices.json'),d=join(dir,'reference.txt')
 try{
  await writeFile(a,bytes,{mode:0o600,flag:'wx'})
  if(indices)await writeFile(c,JSON.stringify(indices),{mode:0o600,flag:'wx'})
  if(reference)await writeFile(d,reference,{mode:0o600,flag:'wx'})
  await run(process.env.KH_PAIR_PYTHON||'python',[fileURLToPath(new URL('./edition-ocr113.py',import.meta.url)),a,b,...(indices?detail?[c,detail==="body"?"body":detail==="primary"?"primary":"detail"]:[c]:reference?['-','all']:[]),...(reference?[d]:[])],{timeout:Math.max(1,Math.min(remainingMs,detail==="body"?180000+indices.length*1600:indices&&detail!=="primary"?210000+indices.length*700:1300000)),windowsHide:true,maxBuffer:262144})
  return (await readFile(b,'utf8')).trim().split('\n').map(l=>JSON.parse(l))
 }finally{
  for(const f of [a,b,c,d])await unlink(f).catch(e=>{if(e.code!=='ENOENT')throw e})
  await rmdir(dir)
 }
}

export async function matchingCover113(source,scan,remaining){
 const dir=await mkdtemp(join(tmpdir(),'kh-proof-'))
 const a=join(dir,'text.docx'),b=join(dir,'scan.pdf'),c=join(dir,'verified.json')
 try{
  await writeFile(a,source,{mode:0o600,flag:'wx'})
  await writeFile(b,scan,{mode:0o600,flag:'wx'})
  await run(process.env.KH_PAIR_PYTHON||'python',[fileURLToPath(new URL('./edition-ocr113.py',import.meta.url)),'--cover',a,b,c],{timeout:Math.min(30000,Math.max(1,remaining)),windowsHide:true,maxBuffer:262144})
  return (await readFile(c,'utf8'))==='true'
 }finally{
  for(const f of [a,b,c])await unlink(f).catch(e=>{if(e.code!=='ENOENT')throw e})
  await rmdir(dir)
 }
}
export function coverCandidate113(pair,pages,map){
 // A cover cannot make an otherwise unqualified edition pass coverage checks.
 if(!pair.coverProof||pair.sourceSetSha256||pages.length!==pair.pages||pages[0]?.trim()||
   map.forward[0]||map.reverse[0]||map.forward.includes(1)||map.reverse.includes(1))return false
 if([map.forward,map.reverse].some(a=>a.length<4||a.filter(Boolean).length<Math.max(3,a.length*.55)))return false
 return map.forward.filter((v,i)=>v&&map.reverse[v-1]===i+1).length>=3
}

function checked(data,hash){
 if(data?.sourceSha256!==hash||createHash('sha256').update(data.bytes).digest('hex')!==hash)throw Error('source_digest_mismatch')
 return data.bytes
}
export function indexPages(index,job){
 if(index.contract!=='public-book-index/1'||index.bookId!==job.ids[0]||index.sourceSha256!==job.hash||index.generation!==job.generation||index.coverageMode!=='text-and-headings'||!Array.isArray(index.rows))throw Error('stale_index')
 if(index.volumes113||job.sourceSetSha256)return volumePages113(index,job)
 if(job.mime==='text/plain'&&index.rows.some(row=>row.text.includes('\f'))){
  const pages=index.rows.map(row=>row.text).join('\n\n').split('\f')
  if(pages.length>50000)throw Error('invalid_text_pages')
  return pages
 }
 const leaves=job.mime==='text/plain'?index.textPageCount:undefined
 if(leaves!==undefined&&(!Number.isSafeInteger(leaves)||leaves<1||leaves>50000||job.pages&&leaves!==job.pages))return []
 const declared=leaves??job.pages
 let n=declared||0
 const grouped=new Map()
 for(const row of index.rows){
  const p=row.pageIndex??(job.mime==='text/plain'?row.paragraphIndex:null)
  if(!Number.isSafeInteger(p)||p<0||p>=50000||row.volumeIndex>0||declared&&p>=declared||typeof row.text!=='string')return []
  if(!grouped.has(p))grouped.set(p,[])
  grouped.get(p).push(row.text)
  n=Math.max(n,p+1)
 }
 return Array.from({length:n},(_,i)=>(grouped.get(i)||[]).join('\n'))
}
// Re-read only uncertain interior scans. A page number is never evidence by itself.
export async function refinePair113(pages,lines,map,reader){
 const f=map.forward,r=map.reverse,selected=new Set()
 let left=-1
 for(let right=0;right<f.length;right++){
  if(!f[right])continue
  if(left>=0&&right-left>1&&right-left<=8&&f[right]-f[left]===right-left){
   for(let j=left+1;j<right;j++){
    const i=f[left]+j-left-1
    if(!r[i]&&(pages[j].match(/[ء-ي]/g)||[]).length>=32)selected.add(i)
   }
  }
  left=right
 }
 if(!selected.size)return []
 const indices=[...selected],more=await reader(indices)
 if(more.length!==indices.length||more.some(a=>!Array.isArray(a)||a.some(x=>typeof x!=='string')))throw Error('invalid_supplemental_ocr')
 const merged=lines.slice()
 indices.forEach((page,k)=>merged[page]=[...new Set([...lines[page],...more[k]])])
 return align.corroborate(pages,merged,map)
}
// Keep both views of the OCR evidence. Accept additional links only by agreement.
export async function recoverFine113(pages,lines,map,read){
 const combined=lines.slice()
 const first=await refinePair113(pages,combined,map,async ids=>{
  const around=new Set()
  for(const p of ids)for(let j=Math.max(0,p-2);j<=Math.min(lines.length-1,p+2);j++)around.add(j)
  const requested=[...around].sort((a,b)=>a-b),rows=await read(requested,false)
  if(!Array.isArray(rows)||rows.length!==requested.length||rows.some(a=>!Array.isArray(a)||a.some(x=>typeof x!=='string')))throw Error('invalid_supplemental_ocr')
  requested.forEach((p,k)=>{combined[p]=[...new Set(lines[p].concat(rows[k]))]})
  return ids.map(p=>combined[p])
 })
 const a=structuredClone(map),b=structuredClone(map)
 let chosen,high
 const all=await refinePair113(pages,combined,a,async ids=>{
  chosen=ids
  high=await read(ids,true)
  return high
 })
 if(!all.length)return {first,fine:[]}
 const second=await refinePair113(pages,lines,b,ids=>{
  if(ids.length!==chosen.length||ids.some((v,k)=>v!==chosen[k]))throw Error('different_candidate_windows')
  return high
 })
 const agree=new Set(second.map(x=>x.text+'/'+x.scan))
 const fine=all.filter(x=>agree.has(x.text+'/'+x.scan)&&!map.forward[x.text-1]&&!map.reverse[x.scan-1])
 for(const x of fine){map.forward[x.text-1]=x.scan;map.reverse[x.scan-1]=x.text}
 return {first,fine}
}
// Supplement only an already corroborated edition. Never extrapolate book positions.
export async function recoverOrdered113(pages,lines,map,read,enriched=lines){
 const extra=contentsScans113(pages,lines,map)
 const ids=[...new Set([...ordered.selectScans(pages,map),...extra])].sort((a,b)=>a-b)
 if(!ids.length)return []
 const body=await read(ids)
 if(!Array.isArray(body)||body.length!==ids.length||body.some(r=>!Array.isArray(r)||r.length>38||r.some(s=>typeof s!=='string'||s.length>2048)))throw Error('invalid_ordered_ocr')
 const rows=new Map(ids.map((id,n)=>[id,body[n]]))
 const core=new Map([...rows].filter(([i])=>!extra.includes(i)))
 const first=ordered.proposals113(pages,lines,core,map)
 const both=enriched===lines?first:ordered.proposals113(pages,enriched,core,map)
 const accepted=first.filter(x=>both.some(y=>x.text===y.text&&x.scan===y.scan&&x.shared===y.shared))
 for(const x of accepted){
  map.forward[x.text-1]=x.scan
  if(!x.shared)map.reverse[x.scan-1]=x.text
 }
 const contents=movedContents113(pages,new Map(extra.map(i=>[i,rows.get(i)])),map)
 if(contents.length)map.contents=contents
 return accepted
}

// Persist only completed, verified OCR ranges. The original bytes are rechecked on every attempt.
const digest113=v=>createHash('sha256').update(v).digest('hex')
const pause113=()=>Object.assign(Error('ocr_range_deferred'),{deferred:true})
export async function readRanges113({pair,gateway,bytes,phase,indices,remaining,readPart=readScan,batchSize=128,reference}){
 const primary=phase==='primary',width=Math.min(phase==='body'?16:phase==='detail'?48:128,batchSize)
 if(!Number.isInteger(width)||width<1)throw Error('invalid_batch_size')
 const key=digest113(JSON.stringify([primary&&reference?2:1,pair.fingerprint,phase,indices??null]))
 const lines=[]
 let total=primary?undefined:indices.length
 const valid=(v,start)=>v?.key===key&&v.start===start&&Number.isSafeInteger(v.total)&&v.total>0&&v.total<=50000&&
  (total===undefined||v.total===total)&&Array.isArray(v.rows)&&v.rows.length>0&&v.rows.length<=128&&start+v.rows.length<=v.total&&
  v.rows.every(row=>Array.isArray(row)&&row.every(s=>typeof s==='string'))
 while(total===undefined||lines.length<total){
  const start=lines.length,request={op:'pair-progress',pair,phase,cursor:start}
  if(remaining()<5000)throw pause113()
  if(pair.resume){
   const {saved}=await gateway(request)
   if(saved&&typeof saved.payload==='string'&&digest113(saved.payload)===saved.digest){
    let value
    try{value=JSON.parse(gunzipSync(Buffer.from(saved.payload,'base64'),{maxOutputLength:8388608}).toString('utf8'))}catch{}
    if(valid(value,start)){total=value.total;lines.push(...value.rows);continue}
   }
  }
  if(remaining()<45000)throw pause113()
  const selection=primary?[start,width]:indices.slice(start,start+width)
  let raw
  try{raw=await readPart(bytes,selection,primary?'primary':phase==='body'?'body':phase==='detail',remaining()-5000,primary?reference:undefined)}
  catch(error){if(error?.killed&&remaining()<45000)throw pause113();throw error}
  if(!Array.isArray(raw))throw Error('invalid_ocr_range')
  const block={key,start,total:primary?raw[0]:total,rows:primary?raw.slice(1):raw}
  if(!valid(block,start)||block.rows.length!==Math.min(width,block.total-start))throw Error('invalid_ocr_range')
  total=block.total
  let payload
  for(;;){
   const plain=Buffer.from(JSON.stringify(block))
   if(plain.length<=8388608){
    payload=gzipSync(plain).toString('base64')
    if(payload.length<=1048576)break
   }
   if(block.rows.length===1)throw Error('ocr_page_too_large')
   block.rows.length=Math.ceil(block.rows.length/2)
  }
  const saved=await gateway({...request,payload})
  if(saved?.digest!==digest113(payload))throw Error('ocr_checkpoint_not_saved')
  lines.push(...block.rows)
 }
 return lines
}

// A conversion receipt is supplied by the trusted index runner, never by book
// metadata. The receipt binds the exact EPUB, scan and ordered indexed text.
// Unavailable or outdated evidence leaves the usual content comparison intact.
export async function verifiedSpine113(pair,pages,env=process.env){
 if(pair.mime!=='application/epub+zip'||pair.sourceSetSha256||!pages.length||pages.length>50000)return
 const file=env.KH_PAIR_VERIFIED_SPINES,pin=env.KH_PAIR_VERIFIED_SPINES_SHA256
 if(!file||!/^[a-f0-9]{64}$/.test(pin)||!/^[a-f0-9]{64}$/.test(pair.hash)||!/^[a-f0-9]{64}$/.test(pair.pdfHash))return
 try{
  const bytes=await readFile(file)
  if(digest113(bytes)!==pin)return
  const proof=JSON.parse(bytes.toString('utf8'))
  if(proof.contract!=='verified-ocr-spine/1')return
  const item=proof.entries?.[pair.hash]
  if(item?.pdf!==pair.pdfHash||item.pages!==pages.length||item.text!==digest113(JSON.stringify(pages)))return
  const forward=pages.map((_,i)=>i+1)
  return {source:'content',forward,reverse:forward.slice()}
 }catch{return}
}

// For newly uploaded OCR books with no local conversion receipt, a marker
// alone proves nothing. Confirm the scan hash, indexed text, existing anchors
// and the complete illustration on each short, otherwise unaligned leaf.
export async function recoverEpubImages113(pair,pages,map,bytes,fetchBytes,remaining,body=new Map(),evidence=[]){
 const n=pages.length
 if(!pair.epubProof||pair.mime!=='application/epub+zip'||pair.sourceSetSha256||
    !map||map.forward?.length!==n||map.reverse?.length!==n||remaining()<45000)return
 const indices=[],blank=[],supplement=[]
 for(let i=0;i<n;i++){
  const a=map.forward[i],b=map.reverse[i]
  if(a===i+1&&b===i+1)continue
  if(a!==null||b!==null)return
  if(pages[i].trim().length<=256)indices.push(i)
  // A white leaf needs two immediately adjacent, independent text anchors.
  if(!pages[i].trim()&&map.forward[i-1]===i&&map.forward[i+1]===i+2&&
     pages[i-1]?.trim()&&pages[i+1]?.trim())blank.push(i)
  if(confirmSupplement113(pages[i],body.get(i)))supplement.push(i)
 }
 const anchored=map.forward.filter(Boolean).length
 if(!indices.length&&!supplement.length)return
 // A short book may contain just two text pages and illustrated front matter.
 // Before using this path, require independent, substantial OCR on at least
 // half the book. All leaves must then match full, unique plates in order.
 const fullProof=anchored<Math.max(3,n*.55)
 if(fullProof){
  if(anchored<2||anchored*2<n||n>8||indices.length!==n-anchored)return
  const strong=new Set(evidence.filter(([i,j,support])=>i===j&&map.forward[i-1]===i&&support>=80).map(([i])=>i))
  if(strong.size!==anchored)return
 }
 const source=await fetchBytes('epub-proof',pair.hash)
 const {openEpub,cleanMarkup}=await import('../app/src/epub_import.ts')
 const {parsed,files}=openEpub(source,'source.epub','index')
 if(parsed.scanOrigin113?.pdf!==pair.pdfHash||parsed.scanOrigin113.pages!==n||
    parsed.chapters.length!==n)return
 if(!parsed.chapters.every((ch,i)=>ch.text===pages[i])){
  // Older indexes included the XHTML title and navigation. Reproduce that
  // exact serialization for the entire spine from the verified source.
  // Never strip arbitrary prefixes or accept mixed or partial matches.
  const decode=new TextDecoder('utf-8',{fatal:true})
  if(!parsed.chapters.every((ch,i)=>files[ch.path]&&cleanMarkup(decode.decode(files[ch.path]))===pages[i]))return
 }
 // Supplemental matches require an almost complete, unshifted scan.
 if(anchored>=Math.max(8,n*.9)){
  for(const i of supplement)map.forward[i]=map.reverse[i]=i+1
 }
 if(!indices.length)return
 const dir=await mkdtemp(join(tmpdir(),'kh-leaves-'))
 const paths=['source.epub','scan.pdf','leaves.json','matches.json'].map(name=>join(dir,name))
 try{
  for(const [i,data] of [source,bytes,JSON.stringify(fullProof?{count:n,indices:pages.map((_,i)=>i),fullProof:true}:{count:n,indices,blank})].entries())await writeFile(paths[i],data,{mode:0o600,flag:'wx'})
  await run(process.env.KH_PAIR_PYTHON||'python',[fileURLToPath(new URL('./edition-ocr113.py',import.meta.url)),'--epub-images',...paths],{timeout:Math.min(120000,Math.max(1,remaining()-5000)),windowsHide:true,maxBuffer:262144})
  const matched=JSON.parse(await readFile(paths[3],'utf8'))
  if(fullProof){
   if(!Array.isArray(matched)||matched.length!==n||!matched.every((v,i)=>v===i))return
   for(const i of indices)map.forward[i]=map.reverse[i]=i+1
   return
  }
  const eligible=new Set(indices)
  if(!Array.isArray(matched)||matched.some(i=>!eligible.has(i)))return
  for(const i of matched)map.forward[i]=map.reverse[i]=i+1
 }finally{
  for(const file of paths)await unlink(file).catch(e=>{if(e.code!=='ENOENT')throw e})
  await rmdir(dir)
 }
}

export async function drainPairs113(gateway,{scan=readScan,limit=20,readPart,batchSize,readPublicWord,deadline=performance.now()+1650000}={}){
 const summary={ready:0,distinct:0,retry:0}
 for(let i=0;i<limit;i++){
  const {job:pair,retryAfter}=await gateway({op:'pair-next'})
  if(!pair)return retryAfter?{...summary,retryAfter}:summary
  const remaining=()=>Math.floor(deadline-performance.now())
  const fetchBytes=async(kind,hash)=>checked(await gateway({op:'pair-read',kind,pair},true),hash)
  try{
   const index=JSON.parse((await fetchBytes('index',pair.manifest)).toString('utf8'))
   const pages=await visibleWordPages113(pair,index,indexPages(index,pair),readPublicWord)
   let map=null
   if(pages.length){
    const bytes=await fetchBytes('pdf',pair.pdfHash)
    map=await verifiedSpine113(pair,pages)
    if(!map){
     const chunked=pair.checkpointVersion===1&&scan===readScan
     const reference=scan===readScan?pages.join('\n'):undefined
     const read=(phase,indices)=>readRanges113({pair,gateway,bytes,phase,indices,remaining,readPart,batchSize,reference})
     const lines=chunked?await read('primary'):scan===readScan?await readScan(bytes,null,false,Math.max(1,remaining()),reference):await scan(bytes)
     if(!Array.isArray(lines)||!lines.length||lines.length>50000)throw Error('invalid_ocr')
     const alignment=align(pages,lines)
     map=alignment.map
     const body=new Map()
     if(scan===readScan){
      const enriched=lines.slice()
      await recoverFine113(pages,lines,map,async(ids,detail)=>{
       const more=chunked?await read(detail?'detail':'around',ids):await readScan(bytes,ids,detail)
       ids.forEach((i,n)=>{enriched[i]=[...new Set([...enriched[i],...more[n]])]})
       return more
      })
      // Preserve verified anchors even if the optional extra pass runs out of time.
      const bodies=async ids=>{
       const rows=chunked?await read("body",ids):await readScan(bytes,ids,"body",Math.max(1,remaining()))
       if(pair.epubProof)ids.forEach((id,i)=>body.set(id,rows[i]))
       return rows
      }
      if(chunked)await recoverOrdered113(pages,lines,map,bodies,enriched)
      else if(remaining()>45000){
       try{await recoverOrdered113(pages,lines,map,bodies,enriched)}
       catch(error){if(!error?.killed||error?.signal!=='SIGTERM')throw error}
      }
     }
     if(scan===readScan&&pair.epubProof){
      try{await recoverEpubImages113(pair,pages,map,bytes,fetchBytes,remaining,body,alignment.evidence)}
      catch(error){if(error?.message==='source_digest_mismatch')throw error} // Optional visual pass cannot discard proven text anchors.
     }
     if(scan===readScan&&coverCandidate113(pair,pages,map)){
      if(remaining()<45000)throw pause113()
      const word=await fetchBytes('word-cover',pair.hash)
      if(await matchingCover113(word,bytes,remaining()-5000)){
       map.forward[0]=1
       map.reverse[0]=1
      }
     }
    }
   }
   const {status}=await gateway({op:'pair-finish',pair,map})
   if(status!=='ready'&&status!=='distinct')throw Error('activation_rejected')
   summary[status]++
  }catch(error){
   await gateway({op:'pair-finish',pair,retry:true,...(error?.deferred?{deferred:true}:{})}).catch(()=>{})
   if(error?.deferred)return {...summary,deferred:true}
   summary.retry++
   return summary
  }
 }
 return {...summary,more:true}
}
export async function runAutomaticPairs113(gateway,options={}){
 const {sleep=ms=>new Promise(done=>setTimeout(done,ms))}=options
 const result={ready:0,distinct:0,retry:0}
 const deadline=options.deadline??performance.now()+1650000
 let attempts=0
 for(let round=0;round<8;round++){
  const part=await drainPairs113(gateway,{...options,deadline})
  result.ready+=part.ready;result.distinct+=part.distinct
  if(part.deferred)return {...result,deferred:true}
  if(part.more)continue
  if(!part.retry&&!part.retryAfter)return result
  if(++attempts>3||part.retryAfter>60)break
  await sleep(1000*(part.retryAfter||4*2**(attempts-1)))
 }
 result.retry=1
 return result
}
