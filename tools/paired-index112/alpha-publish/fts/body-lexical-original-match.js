// Final verification of coarse folded FTS candidates. Different original
// spellings can share a surface while belonging to different lexical roots.
// A surface position/count is never sufficient evidence for a root result.
import {createDiacriticMatcher} from '../../packages/search/src/diacritic_match_core.js'
import {resolveBodyOriginalSpelling,validateBodySpellingResolution} from './body-spelling-resolution.js'
export function* iterateOriginalBodyLexical({text,groups,mode,normalizeWithMap,analyzeSpelling,originalQuery,respectDiacritics=false,excluded=[],respectExcludedDiacritics=false,limit=40,signal,spellingResolution}){
 if(typeof respectDiacritics!=='boolean'||respectDiacritics&&(typeof originalQuery!=='string'||!originalQuery.trim()||originalQuery.length>256))throw Error('body_original_strict_query')
 if(!Number.isSafeInteger(limit)||limit<1||limit>100||!Array.isArray(excluded)||excluded.length>32||excluded.some(value=>typeof value!=='string'||!value.trim()||value.length>256)||typeof respectExcludedDiacritics!=='boolean')throw Error('body_original_lexical_request')
 if(typeof text!=='string'||!['root','morphological'].includes(mode)||typeof normalizeWithMap!=='function'||typeof analyzeSpelling!=='function'||!Array.isArray(groups)||!groups.length||groups.length>12||groups.some(group=>!Array.isArray(group)||!group.length||group.length>64||group.some(value=>typeof value!=='string'||!value||/\s/u.test(value))))throw Error('body_original_lexical_request')
 if(signal?.aborted)throw new DOMException('Search superseded','AbortError')
 validateBodySpellingResolution(spellingResolution)
 const literal=createDiacriticMatcher(normalizeWithMap)
 const originalWords=respectDiacritics?originalQuery.trim().split(/\s+/u):[]
 if(respectDiacritics&&originalWords.length!==groups.length)throw Error('body_original_strict_query')
 if(excluded.some(value=>!literal(text,value,respectExcludedDiacritics).next().done))return;
 const mapped=normalizeWithMap(text),alternatives=groups.map(group=>new Set(group)),cache=new Map(),tokens=[]
 for(const token of mapped.text.matchAll(/\S+/gu)){
  if(signal?.aborted)throw new DOMException('Search superseded','AbortError')
  const start=mapped.originalOffsets[token.index],last=mapped.originalOffsets[token.index+token[0].length-1]
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(last))throw Error('body_original_lexical_offsets')
  let end=last+String.fromCodePoint(text.codePointAt(last)).length
  while(end<text.length&&/\p{M}/u.test(String.fromCodePoint(text.codePointAt(end))))end+=String.fromCodePoint(text.codePointAt(end)).length
  const spelling=text.slice(start,end),key=resolveBodyOriginalSpelling({spelling:spelling.normalize('NFKC'),surface:token[0]},value=>normalizeWithMap(value).text,spellingResolution)
  let analysis=key===null?analyzeSpelling(token[0]):cache.get(key)
  if(!analysis){analysis=analyzeSpelling(key);cache.set(key,analysis)}
  const values=mode==='root'?analysis.roots:analysis.stems
  if(!Array.isArray(values)||values.some(value=>typeof value!=='string'))throw Error('body_original_lexical_analysis')
  if(key===null&&values.length)throw Error('body_original_expanded_analysis')
  tokens.push({start,end,values})
 }

 for(let at=0;at<=tokens.length-groups.length;){
  if(signal?.aborted)throw new DOMException('Search superseded','AbortError')
  if(alternatives.every((group,index)=>{
   const token=tokens[at+index]
   if(!token.values.some(value=>group.has(value)))return false
   if(!respectDiacritics)return true
   const original=text.slice(token.start,token.end),match=literal(original,originalWords[index],true).next()
   return !match.done&&match.value.start===0&&match.value.end===original.length
  })){
   yield {ordinal:at,start:tokens[at].start,end:tokens[at+groups.length-1].end};at+=groups.length
  }else at++
 }

}

// The public single-row return contract stays exact. Only display hits are capped;
// complete consumers use the same generator and the same non-overlap advance.
export function matchOriginalBodyLexical(request){
 const limit=request?.limit??40;let occurrences=0;const hits=[];
 for(const hit of iterateOriginalBodyLexical(request)){occurrences++;if(!Number.isSafeInteger(occurrences))throw Error('body_original_lexical_count');if(hits.length<limit)hits.push(hit)}return {occurrences,hits};
}