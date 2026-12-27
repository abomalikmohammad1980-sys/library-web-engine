import {createHash} from 'node:crypto'
const hash=b=>createHash('sha256').update(b).digest('hex')
export async function extractVolumes113({job,lease,gateway,extract}){
 const {parts,sourceSetSha256}=job.volumes113
 const rows=[],headings=[]
 for(const [volumeIndex,part] of parts.entries()){
  const input={lease,sourceSetSha256,partNumber:volumeIndex+1}
  const source=await gateway({...input,op:'source'},true)
  if(hash(source.bytes)!==part.sourceSha256||source.sourceSha256!==part.sourceSha256)throw Error('source_digest_mismatch')
  const mapping=await gateway({...input,op:'map'},true)
  if(mapping.sourceSha256!==part.sourceSha256||hash(mapping.bytes)!==part.mapSha256)throw Error('word_map_digest_mismatch')
  const map=JSON.parse(mapping.bytes.toString('utf8'))
  if(map.totalPages!==part.totalPages)throw Error('word_map_source_mismatch')
  const data=await extract({mime:job.mime,bytes:new Uint8Array(source.bytes),map,signedVolume113:true})
  if(data.coverageMode!=='text-and-headings'||!data.rows?.length)throw Error('volume_text_missing')
  const positions=new Map(data.rows.map(r=>[r.paragraphIndex,r.pageIndex]))
  for(const [items,dest] of [[data.rows,rows],[data.headings,headings]]){
   for(const r of items){
    const pageIndex=r.pageIndex??positions.get(r.paragraphIndex)
    if(!Number.isInteger(pageIndex)||pageIndex<0||pageIndex>=part.totalPages)throw Error('volume_page_invalid')
    dest.push({...r,volumeIndex,pageIndex,partLabel:String(volumeIndex+1)})
   }
   if(dest.length>100000)throw Error('extraction_row_bound')
  }
 }
 return {coverageMode:'text-and-headings',rows,headings}
}

// Keep hit coordinates local. Only the scan aligner uses a continuous sequence.
export function volumePages113(index,job){
 const layout=index.volumes113
 if(!layout||!job.sourceSetSha256||layout.sourceSetSha256!==job.sourceSetSha256||!Array.isArray(layout.parts)||layout.parts.length<2||layout.parts.length>21||layout.parts[0].sourceSha256!==job.hash)throw Error('volume_identity_changed')
 const pages=[],starts=[]
 for(const [i,p] of layout.parts.entries()){
  if(p.partNumber!==i+1||!Number.isSafeInteger(p.totalPages)||p.totalPages<1||pages.length+p.totalPages>20000)throw Error('volume_layout_invalid')
  starts.push(pages.length)
  for(let j=0;j<p.totalPages;j++)pages.push([])
 }
 if(job.pages&&job.pages!==pages.length)throw Error('volume_layout_changed')
 const seen=new Set()
 for(const r of index.rows){
  const part=layout.parts[r.volumeIndex]
  if(!Number.isSafeInteger(r.volumeIndex)||!part||!Number.isSafeInteger(r.pageIndex)||r.pageIndex<0||r.pageIndex>=part.totalPages||typeof r.text!=='string'||!r.text.trim())throw Error('volume_anchor_invalid')
  pages[starts[r.volumeIndex]+r.pageIndex].push(r.text)
  seen.add(r.volumeIndex)
 }
 if(seen.size!==layout.parts.length)throw Error('volume_text_missing')
 return pages.map(p=>p.join('\n'))
}
