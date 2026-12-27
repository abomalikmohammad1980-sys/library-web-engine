// Original-coordinate folding for large paragraphs. Keep index.ts byte-stable:
// its source bytes are pinned by accepted analysis/reading profile identities.
// This implementation has the same semantic folding and UTF-16 map, with a
// bounded output buffer instead of repeatedly inspecting a growing rope.
const characterFolds=new Map()
export function normalizeArabicSearchWithMapLinear(value){
 const ignoredNotes=/^[\(\[\{﴿（]\s*[0-9٠-٩۰-۹]+\s*[\)\]\}﴾）]/u
 let buffer='',hasText=false,separator=false;const chunks=[],originalOffsets=[]
 const append=(folded,position)=>{buffer+=folded;for(let at=0;at<folded.length;at++)originalOffsets.push(position);if(buffer.length>=4096){chunks.push(buffer);buffer=''}}
 for(let index=0;index<value.length;){
  const note='([{﴿（'.includes(value[index])?ignoredNotes.exec(value.slice(index)):null
  if(note){separator=hasText;index+=note[0].length;continue}
  const point=value.codePointAt(index),raw=String.fromCodePoint(point),width=raw.length;index+=width
  if(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/u.test(raw))continue
  let folded=characterFolds.get(raw)
  if(folded===undefined){folded=raw.toLocaleLowerCase('ar').replace(/[أإآٱ]/u,'ا').replace(/ى/u,'ي');if(characterFolds.size<4096)characterFolds.set(raw,folded)}
  if(!/[\p{L}\p{N}]/u.test(folded)){separator=hasText;continue}
  if(separator&&hasText)append(' ',index-width)
  separator=false;append(folded,index-width);hasText=true
 }
 if(buffer)chunks.push(buffer)
 return {text:chunks.join(''),originalOffsets}
}
