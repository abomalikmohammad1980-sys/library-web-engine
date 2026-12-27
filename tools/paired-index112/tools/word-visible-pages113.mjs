// Word sometimes attaches an initial form feed to the preceding page. Keep the
// DOCX paragraph intact, but anchor it to the visible text when both maps agree.
export function wordVisiblePages113(map,sourceHash){
 const out=new Map(),native=map?.nativeWordLines
 if(!native||native.sourceSha256!==sourceHash||native.totalPages!==map.totalPages||!Array.isArray(native.lines)||!Array.isArray(map.fragments))return out
 const parts=new Map(),starts=new Map(),breaks=new Map()
 for(const x of map.fragments){
  if(!x||!Number.isSafeInteger(x.paragraphIndex))continue
  parts.set(x.paragraphIndex,parts.has(x.paragraphIndex)?null:x)
 }
 for(const x of native.lines){
  if(x?.story!=='body'||typeof x.sourceText!=='string'||!Number.isSafeInteger(x.startOffset))continue
  if(!x.sourceText.trim()){
   if(x.sourceText.includes('\f')&&x.startOffset===0&&x.sourceText.length===x.endOffset)breaks.set(x.paragraphIndex,x)
   continue
  }
  const old=starts.get(x.paragraphIndex)
  if(!old||old.startOffset>x.startOffset)starts.set(x.paragraphIndex,x)
 }
 for(const p of map.paragraphs){
  const id=p.paragraphIndex,f=parts.get(id),l=starts.get(id)
  if(!f||!l||f.text!==p.text||l.physicalPage!==f.physicalPage||f.physicalPage<=p.physicalPage||f.physicalPage>map.totalPages||!Number.isSafeInteger(f.physicalPage))continue
  const separator=breaks.get(id)
  if(!separator||separator.physicalPage!==p.physicalPage||separator.endOffset!==l.startOffset)continue
  // The paragraph map strips layout controls. Native offsets still count them.
  if(p.text.startsWith(l.sourceText)||p.text.startsWith(separator.sourceText+l.sourceText))out.set(id,f.physicalPage)
 }
 return out
}
