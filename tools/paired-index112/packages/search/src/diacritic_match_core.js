const arabicMark=/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/u
const arabicCompositions=/[\u0627\u0648\u064A\u06D5\u06C1\u06D2]\p{M}+/gu
// Older indexes folded before canonical composition. Only these Arabic
// compositions can change the folded letters, rather than just their marks.
const legacyLetter=Object.freeze({'ؤ':'و','ئ':'ي','ۀ':'ە','ۂ':'ہ','ۓ':'ے'})
export function diacriticLegacyLetter(letter){return legacyLetter[letter]??letter}

function canonicalArabicMap(value,normalizeWithMap){
 if(!/[\u0653-\u0655]/u.test(value))return normalizeWithMap(value)
 let canonical='',from=0,offsets=[]
 const unchanged=end=>{canonical+=value.slice(from,end);for(;from<end;from++)offsets.push(from)}
 for(const match of value.matchAll(arabicCompositions)){
  const composed=match[0].normalize('NFC')
  if(composed===match[0])continue
  unchanged(match.index);canonical+=composed
  for(let i=0;i<composed.length;i++)offsets.push(match.index)
  from=match.index+match[0].length
 }
 if(!from)return normalizeWithMap(value)
 unchanged(value.length)
 const mapped=normalizeWithMap(canonical)
 return {text:mapped.text,originalOffsets:mapped.originalOffsets.map(at=>offsets[at])}
}
function trailingMarks(text,at){
 const character=String.fromCodePoint(text.codePointAt(at))
 let end=at+character.length,marks=[...character.normalize('NFD')].filter(point=>arabicMark.test(point)).join('')
 while(end<text.length){
  const point=String.fromCodePoint(text.codePointAt(end))
  if(point==='ـ'){end+=point.length;continue}
  if(!/\p{M}/u.test(point))break
  if(arabicMark.test(point))marks+=point
  end+=point.length
 }
 return {marks:[...marks].sort().join(''),end}
}
// Identical original-text verification in browser and server adapters.
export function createDiacriticMatcher(normalizeWithMap){
 if(typeof normalizeWithMap!=='function')throw Error('diacritic_match_normalizer')
 return function* findDiacriticMatches(text,query,respectDiacritics=false,wholeWords=true){
  if(typeof text!=='string'||typeof query!=='string'||typeof respectDiacritics!=='boolean')throw Error('diacritic_match_request')
  const source=respectDiacritics?canonicalArabicMap(text,normalizeWithMap):normalizeWithMap(text),needle=respectDiacritics?canonicalArabicMap(query,normalizeWithMap):normalizeWithMap(query)
  if(!needle.text)return
  let from=0
  while(from<=source.text.length-needle.text.length){
   const at=source.text.indexOf(needle.text,from);if(at<0)return
   let valid=!wholeWords||(at===0||source.text[at-1]===' ')&&(at+needle.text.length===source.text.length||source.text[at+needle.text.length]===' ');
   if(valid&&respectDiacritics)for(let i=0;i<needle.text.length;i++){
    if(needle.text[i]===' ')continue
    if(trailingMarks(text,source.originalOffsets[at+i]).marks!==trailingMarks(query,needle.originalOffsets[i]).marks){valid=false;break}
   }
   if(valid){const start=source.originalOffsets[at],last=source.originalOffsets[at+needle.text.length-1];yield {start,end:trailingMarks(text,last).end};from=at+needle.text.length}
   else from=at+1
  }
 }
}
