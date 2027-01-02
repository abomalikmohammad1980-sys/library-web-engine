import {normalizeWordPageText as norm,matchesWordPageParagraph as matches,wordComparableSymbolText as symbolText,wordInlineSourceOffsets as offsets} from '../packages/ooxml-model/dist/index.js'
// Only accept lossless canonical spelling or combinations of source-proven
// Word placeholders. Keep output text, source offsets and native pages intact.
function equivalent(p,w){
 const word=norm(w).normalize('NFC')
 if(word===norm(p.text).normalize('NFC'))return true
 const symbols=symbolText(p),positions=offsets(p)
 if(symbols.length!==p.text.length||positions.length!==(p.anchors??[]).filter(a=>a.inlineFlow).length)return false
 if(!positions.length||symbols===p.text)return false
 let cursor=0,story=''
 for(const at of positions.slice().sort((a,b)=>a-b)){
  if(!Number.isSafeInteger(at)||at<cursor||at>symbols.length)return false
  story+=symbols.slice(cursor,at)+'/';cursor=at
 }
 return norm(story+symbols.slice(cursor)).normalize('NFC')===word
}
export function recoverWordMatch(model,map,hash,volume){
 const src=model.paragraphs,dst=map.paragraphs
 const claims=[map.nativeWordNotes,map.nativeWordLines].filter(Boolean)
 const identity=claims.length>0&&claims.every(x=>x.sourceSha256===hash)
 const base=dst[0]?.paragraphIndex
 let stable=(base===0||base===1)&&src.length===dst.length&&!!src.length,firstOff=0,sourceTextCount=0,mapTextCount=0,changed=0,unproved=false
 for(let i=0;i<Math.max(src.length,dst.length);i++){
  const p=src[i],q=dst[i]
  if(p&&norm(p.text))sourceTextCount++
  if(q&&norm(q.text))mapTextCount++
  if(!p||!q||q.paragraphIndex!==i+base||(i>0&&q.physicalPage<dst[i-1].physicalPage))stable=false
  if(!p||!q||!matches(q.text,p)){
   if(!firstOff)firstOff=i+1
   if(!p||!q||!equivalent(p,q.text))unproved=true
   else changed++
  }
 }
 const flags=(identity?1:0)|(stable?2:0)|(unproved?4:0)|(volume?8:0)|(changed?16:0)
 if(!volume&&identity&&stable&&changed&&!unproved)return {indices:src.map((_,i)=>i)}
 const proof=boundaries(src,dst,base,!volume&&identity,tocEvidence166(map,hash,!volume&&identity))
 if(proof.indices)return proof
 return {diagnostic:{sourceCount:src.length,mapCount:dst.length,firstOff,sourceTextCount,mapTextCount,flags,...proof.info}}
}

// Word may count visual line boundaries as paragraphs. Only group adjacent
// entries on one page. No visible character, number or punctuation can be
// inserted, removed or reordered. Index the original model paragraphs.
function boundaries(src,dst,base,eligible,attestedToc){
 const info={sourceAt:0,mapAt:0,mapExtra:0,sourceExtra:0,mapBlank:0,sourceBlank:0,sourceBreaks:0,mapControls:0,kind:0,images:0,table:0,layout:0}
 const indices=Array(src.length),left=[],right=[]
 let monotone=true
 for(let i=0;i<src.length;i++){
  const p=src[i],text=norm(p.text)
  if(!text&&!p.anchors?.some(a=>a.inlineFlow)){info.sourceBlank++;continue}
  left.push(i)
 }
 for(let j=0;j<dst.length;j++){
  const q=dst[j]
  if(q.paragraphIndex!==base+j||j>0&&q.physicalPage<dst[j-1].physicalPage)monotone=false
  if(!norm(q.text)){info.mapBlank++;continue}
  right.push(j)
 }
 info.layout=(monotone?1:0)|(base===0||base===1?2:0)
 let s=0,d=0
 const eq=(p,t)=>matches(t,p)||equivalent(p,t)
 const canonical=t=>norm(t).normalize('NFC')
 while(s<left.length&&d<right.length){
  const i=left[s],j=right[d],p=src[i],q=dst[j]
  if(eq(p,q.text)||attestedToc(p,q)){indices[i]=j;s++;d++;continue}
  if(!norm(p.text)&&p.anchors?.some(a=>a.inlineFlow)){s++;continue}
  let grouped=false
  // Split at actual whitespace only, allowing a Word line break but never
  // joining two fragments to construct a new word or number.
  if(/\s/u.test(p.text)){
   const target=canonical(p.text)
   let piece=canonical(q.text)
   for(let n=1;n<=32&&d+n<right.length&&target.startsWith(piece+' ');n++){
    const r=dst[right[d+n]]
    if(r.physicalPage!==q.physicalPage)break
    piece+=' '+canonical(r.text)
    if(piece===target){indices[i]=j;s++;d+=n+1;grouped=true;break}
   }
  }
  if(grouped)continue
  // Counters describe the discontinuity, never expose text or source bytes.
  info.sourceAt=i+1;info.mapAt=j+1
  info.sourceBreaks=(p.text.match(/[\n\r\f\v]/g)||[]).length
  info.mapControls=(q.text.match(/[\x00-\x1f]/g)||[]).length
  info.kind=(/[\p{L}]/u.test(q.text)?1:0)|(/\p{N}/u.test(q.text)?2:0)|(/^\/+$/.test(norm(q.text))?4:0)|(/[\uf000-\uf0ff]/u.test(p.text)?8:0)|(p.runs.some(r=>r.noteRef)?16:0)|(p.runs.some(r=>r.hidden)?32:0)|(canonical(p.text).startsWith(canonical(q.text))?64:0)|(canonical(q.text).startsWith(canonical(p.text))?128:0)
  info.images=p.anchors?.filter(a=>a.inlineFlow).length??0;info.table=p.cell||p.tableCell?1:0
  for(let n=1;n<=64;n++){
   if(!info.mapExtra&&right[d+n]!==undefined&&eq(p,dst[right[d+n]].text))info.mapExtra=n
   if(!info.sourceExtra&&left[s+n]!==undefined&&eq(src[left[s+n]],q.text))info.sourceExtra=n
  }
  return {info}
 }
 while(s<left.length&&!norm(src[left[s]].text))s++
 if(s!==left.length||d!==right.length||!eligible||info.layout!==3||!left.length||!right.length){
  info.sourceAt=(left[s]??src.length)+1;info.mapAt=(right[d]??dst.length)+1;return {info}
 }
 let last=indices.find(Number.isSafeInteger)
 if(last===undefined)return {info}
 for(let i=0;i<src.length;i++){
  if(indices[i]===undefined){if(norm(src[i].text)||src[i].toc?.entry?.trim())return {info};indices[i]=last}
  else last=indices[i]
 }
 return {indices,info}
}

function tocEvidence166(map,hash,eligible){
 const native=map.nativeWordLines,capture=map.nativeWordCapture
 if(!eligible||!/^[a-f0-9]{64}$/.test(hash)||!Number.isSafeInteger(map.totalPages)||map.totalPages<1||
    native?.sourceSha256!==hash||capture?.sourceSha256!==hash||native.totalPages!==map.totalPages||capture.totalPages!==map.totalPages||
    !Array.isArray(native.lines)||!Array.isArray(map.fragments))return ()=>false
 let pieces,lines
 const canonical=t=>norm(t).normalize('NFC')
 const positive=s=>{const n=Number(s.replace(/[٠-٩]/gu,c=>String(c.charCodeAt(0)-1632)));return Number.isSafeInteger(n)&&n>0&&n<=map.totalPages}
 return (p,q)=>{
  if(typeof p.toc?.entry!=='string'||!p.toc.entry.trim()||typeof p.toc.pageNum!=='string'||!Array.isArray(p.runs)||
    !Number.isSafeInteger(q.physicalPage)||q.physicalPage<1||q.physicalPage>map.totalPages)return false
  const old=/\t([0-9٠-٩]+)\s*$/u.exec(p.text),current=/\s([0-9٠-٩]+)$/u.exec(canonical(q.text))
  if(!old||!current||p.toc.pageNum!==old[1]||!positive(old[1])||!positive(current[1])||old[1]===current[1]||
     canonical(p.text.slice(0,old.index))!==canonical(p.toc.entry))return false
  const runs=p.runs.filter(r=>!r.hidden)
  if(runs.at(-2)?.text!=='\t'||runs.at(-1)?.text!==old[1]||runs.map(r=>r.sourceText??r.text).join('')!==p.text)return false
  let changed=0
  for(const r of runs){
   const text=r.sourceText??r.text
   if(!/[\uF000-\uF0FF]/u.test(text))continue
   const family=/^Khizana Native [a-f0-9]{20}$/.test(r.family??'')?r.nativeSourceFamily:r.family
   if(family!=='AGA Arabesque'||r.nativeCsFamily&&r.nativeCsFamily!=='AGA Arabesque'||
      text!==r.text||text.length!==1||r.nativeWordSymbolOffsets?.length!==1||
      r.nativeWordSymbolOffsets[0]?.at!==0||r.nativeWordSymbolOffsets[0]?.length!==1)return false
   changed++
  }
  if(!changed)return false
  const story=symbolText(p)
  if(story.length!==p.text.length||canonical(story.slice(0,old.index)+'\t'+current[1])!==canonical(q.text))return false
  if(!pieces){
    pieces=new Map();lines=new Map()
    for(const f of map.fragments){
     if(!f||!Number.isInteger(f.paragraphIndex))continue
     pieces.set(f.paragraphIndex,pieces.has(f.paragraphIndex)?null:f)
    }
    for(const l of native.lines){
     if(l?.story!=='body')continue
     const a=lines.get(l.paragraphIndex)??[]
     a.push(l);lines.set(l.paragraphIndex,a)
    }
  }
  const f=pieces.get(q.paragraphIndex),rows=lines.get(q.paragraphIndex)
  if(!f||f.physicalPage!==q.physicalPage||f.text!==q.text||!rows?.length)return false
  let end=0
  for(const l of rows){
   if(l.physicalPage!==q.physicalPage||typeof l.sourceText!=='string'||!Number.isSafeInteger(l.startOffset)||
      !Number.isSafeInteger(l.endOffset)||l.startOffset<end||l.endOffset<l.startOffset)return false
   end=l.endOffset
  }
  return canonical(rows.map(l=>l.sourceText).join(''))===canonical(q.text)
 }
}
