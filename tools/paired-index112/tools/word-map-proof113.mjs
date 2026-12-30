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
 return {diagnostic:{sourceCount:src.length,mapCount:dst.length,firstOff,sourceTextCount,mapTextCount,flags}}
}
