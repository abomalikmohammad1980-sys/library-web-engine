import {createHash} from 'node:crypto'

const docx='application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const compact=s=>typeof s==='string'?s.replace(/\s+/gu,''):null
// Keep the searchable paragraph intact. Only build anchors for the comparison
// from the visible fragments in the published reader's own page map.
export function fragmentPages113(index,map,n){
 if(map?.totalPages!==n||!Array.isArray(map.fragments)||!Array.isArray(map.paragraphs)||
    !map.fragments.length||map.fragments.length>500000||map.paragraphs.length>100000)return
 const list=new Map(),out=Array.from({length:n},()=>[])
 let page=0,pos=-1
 for(const p of map.paragraphs){
  if(!p||!Number.isSafeInteger(p.paragraphIndex)||p.paragraphIndex<0||list.has(p.paragraphIndex)||typeof p.text!=='string')return
  list.set(p.paragraphIndex,{p,i:list.size,parts:[]})
 }
 for(const f of map.fragments){
  const row=list.get(f?.paragraphIndex)
  if(!row||typeof f.text!=='string'||!Number.isSafeInteger(f.physicalPage)||f.physicalPage<1||f.physicalPage>n||f.physicalPage<page||row.i<pos)return
  page=f.physicalPage;pos=row.i
  row.parts.push(f.text)
  if(f.text.trim())out[page-1].push(f.text)
 }
 let r=0,footnote=0
 for(const {p,parts} of list.values()){
  const text=compact(p.text)
  if(compact(parts.join(''))!==text)return
  if(!text)continue
  const row=index.rows[r++]
  // Native Word represents footnote references by U+0002 and legacy symbol
  // runs by '('. The source extractor retains their numbers and glyph codes.
  // Compare only, requiring the exact sequence; never edit a search row.
  const comparable=text.replace(/\u0002/g,()=>String(++footnote))
  if(!row||compact(row.text)?.replace(/[\uf000-\uf0ff]/g,'(')!==comparable||row.pageIndex!==p.physicalPage-1)return
 }
 if(r!==index.rows.length)return
 return out.map(x=>x.join('\n'))
}
async function readPublic(path,limit,fetcher){
 const res=await fetcher('https://khzanah.com'+path,{headers:{'x-khizana-word-reference':'1'},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(30000)})
 if(!res.ok||Number(res.headers.get('content-length'))>limit){await res.body?.cancel();throw Error('reader_map_unavailable')}
 const chunks=[];let size=0
 for await(const part of res.body){
  if((size+=part.byteLength)>limit)throw Error('reader_map_size')
  chunks.push(part)
 }
 return Buffer.concat(chunks)
}
export async function visibleWordPages113(pair,index,pages,fetcher){
 if(!fetcher||pair.mime!==docx||!pair.coverProof||pair.sourceSetSha256||pair.pages!==pages.length||!pages.length||
    pages.filter(x=>x.trim()).length>=pages.length*.55||!/^src-[a-f0-9]{32,64}$/.test(pair.ids[0]))return pages
 const id=pair.ids[0],path='/api/account/books/'+id+'/file?wordMap=1'
 const {book}=JSON.parse(await readPublic('/api/library/published-books?id='+id,2097152,fetcher))
 const meta=book?.wordBundle
 if(book?.id!==id||book.sourceSha256!==pair.hash||!meta||meta.sourceSha256!==pair.hash||meta.totalPages!==pages.length||
    meta.mapUrl!==path||!Number.isSafeInteger(meta.mapBytes)||meta.mapBytes<1||meta.mapBytes>67108864||!/^[0-9a-f]{64}$/.test(meta.mapSha256))return pages
 const bytes=await readPublic(path,meta.mapBytes,fetcher)
 if(bytes.length!==meta.mapBytes||createHash('sha256').update(bytes).digest('hex')!==meta.mapSha256)throw Error('source_digest_mismatch')
 const map=JSON.parse(bytes)
 for(const proof of [map?.nativeWordLines,map?.nativeWordNotes]){
  if(proof?.sourceSha256&&proof.sourceSha256!==pair.hash)return pages
 }
 const split=fragmentPages113(index,map,pages.length)
 if(!split||pages.some((x,i)=>x.trim()&&!split[i].trim())||
    split.filter(x=>x.trim()).length<=pages.filter(x=>x.trim()).length)return pages
 return split
}
