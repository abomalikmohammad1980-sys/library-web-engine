import {verifyPublicBookLexicalArtifact} from './public-book-lexical-artifact.mjs'
import {normalizeArabicSearch} from '../packages/search/src/index.ts'
import {normalizeArabicSearchWithMapLinear as normalizeArabicSearchWithMap} from '../packages/search/src/original_map_linear.js'
import {lexicalLookupSpelling} from '../alpha-publish/fts/lexical-lookup-spelling.js'
import {matchOriginalBodyLexical} from '../alpha-publish/fts/body-lexical-original-match.js'
import {matchOriginalBodyReadings} from '../alpha-publish/fts/body-lexical-reading-match.js'
import {validLexicalQueryGroups} from '../alpha-publish/fts/lexical-query-groups.js'

// Isolated original-text oracle only. This does not admit a production index.
export function createPublicBookLexicalOfflineSearch({original,artifact,originalArtifactBytes,readCurrent}){
 if(typeof readCurrent!=='function')throw Error('public_lexical_current_reader')
 const source=structuredClone(original),snapshot=structuredClone(artifact)
 const proof=verifyPublicBookLexicalArtifact(source,snapshot,{originalArtifactBytes})
 const words=new Map()
 for(const word of snapshot.words){
  const key=lexicalLookupSpelling(word,normalizeArabicSearch),previous=words.get(key)
  if(previous&&JSON.stringify(previous)!==JSON.stringify(word))throw Error('public_lexical_lookup_collision')
  words.set(key,word)
 }
 const fence=async(revision,signal)=>{
  if(signal?.aborted)throw new DOMException('Search superseded','AbortError')
  const current=await readCurrent(source.bookId)
  if(signal?.aborted)throw new DOMException('Search superseded','AbortError')
  if(current?.public!==true||current.bookId!==source.bookId||current.generation!==source.generation||current.sourceSha256!==source.sourceSha256||current.originalArtifactSha256!==proof.originalArtifactSha256||typeof current.revision!=='string'||!current.revision||revision!==undefined&&current.revision!==revision)throw Error('public_lexical_current_generation')
  return current.revision
 }
 return async request=>{
  const {field,mode,readingGroups,groups,analysisIdentity,offset=0,limit=40,revision,signal}=request
  if(!['body','heading'].includes(field)||!['root','morphological'].includes(mode)||!validLexicalQueryGroups({mode,readingGroups,groups})||mode==='root'&&readingGroups===undefined||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100)throw Error('public_lexical_search_request')
  if(analysisIdentity!==(mode==='root'?proof.readingAnalysisIdentity:proof.analysisIdentity))throw Error('public_lexical_search_identity')
  const currentRevision=await fence(revision,signal)
  if(field==='body'&&!proof.bodySourceIndexed)throw Error('public_lexical_body_coverage_missing')
  let totalDocuments=0,totalOccurrences=0;const hits=[]
  for(const row of snapshot.rows){
   if(row.field!==field)continue
   const text=field==='body'?source.rows[row.ordinal].text:source.headings[row.ordinal].value
   const found=(mode==='root'?matchOriginalBodyReadings:matchOriginalBodyLexical)({text,mode,groups:readingGroups??groups,originalQuery:request.originalQuery,respectDiacritics:request.respectDiacritics??false,excluded:request.excluded??[],respectExcludedDiacritics:request.respectExcludedDiacritics??false,normalizeWithMap:normalizeArabicSearchWithMap,analyzeSpelling:spelling=>{const word=words.get(spelling);if(!word)throw Error('public_lexical_original_word_missing');return word},limit:1,signal})
   if(!found.occurrences)continue
   if(totalDocuments>=offset&&hits.length<limit)hits.push({bookId:source.bookId,generation:source.generation,field,ordinal:row.ordinal,anchor:structuredClone(row.anchor),sourceStart:found.hits[0].start,sourceEnd:found.hits[0].end,occurrenceCount:found.occurrences})
   totalDocuments++;totalOccurrences+=found.occurrences
  }
  await fence(currentRevision,signal)
  return {totalDocuments,totalOccurrences,hits,revision:currentRevision,occurrencesComplete:true,unanalysedWords:mode==='root'?proof.unanalysedReadingWords:proof.unanalysedMorphologicalWords,unanalysedScope:'book-generation',runtimeAccepted:false,productionAccepted:false}
 }
}
