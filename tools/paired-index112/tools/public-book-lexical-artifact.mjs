import {publicSourceWordIdentity,publicSourceWordSpelling,PUBLIC_SOURCE_WORD_VARIANT_IDENTITY} from '../alpha-publish/functions/api/_public-book-lexical-source-word-identity-proposal.js'
import {Analyzer} from 'farahidi'
import {createHash} from 'node:crypto'
import {normalizeArabicSearch} from '../packages/search/src/index.ts'
import {normalizeArabicSearchWithMapLinear as normalizeArabicSearchWithMap} from '../packages/search/src/original_map_linear.js'
import {createLexicalReadingKeys} from '../packages/search/src/lexical_reading_keys.js'
import {createLexicalSpellingAnalysis} from '../packages/search/src/lexical_spelling_analysis.js'
import {lexicalLookupSpelling} from '../alpha-publish/fts/lexical-lookup-spelling.js'
import {resolvePublicOriginalSpellingSupplement,PUBLIC_SPELLING_SUPPLEMENT_CONTRACT} from '../alpha-publish/fts/public-spelling-resolution-supplement.js'
import {lexicalReadingIdentity} from './lexical-reading-generation.mjs'
import {lexicalAnalysisIdentity} from './lexical-analysis-generation.mjs'
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
function originalArtifactIdentity(original,bytes){
 if(bytes===undefined)return {originalArtifactSha256:digest(original),originalSerialization:'canonical-json'}
 if(!Buffer.isBuffer(bytes)&&!(bytes instanceof Uint8Array)||bytes.byteLength>16000000)throw Error('public_lexical_original_bytes')
 const buffer=Buffer.from(bytes)
 let parsed;try{parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer))}catch{throw Error('public_lexical_original_bytes')}
 if(JSON.stringify(parsed)!==JSON.stringify(original))throw Error('public_lexical_original_bytes_changed')
 return {originalArtifactSha256:createHash('sha256').update(buffer).digest('hex'),originalSerialization:'verified-source-bytes'}
}
let profiles
const identities=()=>profiles??=(Object.freeze({analysisIdentity:lexicalAnalysisIdentity(),readingAnalysisIdentity:lexicalReadingIdentity()}))
function sourceRows(original){
 if(!['public-book-index/1','public-book-index-scoped/1'].includes(original?.contract)||typeof original.bookId!=='string'||!original.bookId||!Number.isSafeInteger(original.generation)||original.generation<1||!/^[a-f0-9]{64}$/u.test(original.sourceSha256??'')||!['text-and-headings','pdf-bookmarks-only'].includes(original.coverageMode)||!Array.isArray(original.rows)||!Array.isArray(original.headings)||original.rows.length>(original.contract==='public-book-index-scoped/1'?200000:100000)||original.headings.length>100000||original.coverageMode==='pdf-bookmarks-only'&&original.rows.length)throw Error('public_lexical_original')
 if(Buffer.byteLength(JSON.stringify(original))>16000000)throw Error('public_lexical_source_budget')
 return [...original.rows.map((row,ordinal)=>({field:'body',ordinal,text:row.text,anchor:row})),...original.headings.map((row,ordinal)=>({field:'heading',ordinal,text:row.value,anchor:row}))]
}
function tokens(text,spellingSurfaceVariants=false){
 if(typeof text!=='string'||text.length>1000000)throw Error('public_lexical_text')
 const mapped=normalizeArabicSearchWithMap(text),rows=[]
 for(const match of mapped.text.matchAll(/\S+/gu)){
  const start=mapped.originalOffsets[match.index],last=mapped.originalOffsets[match.index+match[0].length-1]
  let end=last+String.fromCodePoint(text.codePointAt(last)).length
  while(end<text.length&&/\p{M}/u.test(String.fromCodePoint(text.codePointAt(end))))end+=String.fromCodePoint(text.codePointAt(end)).length
  rows.push({spelling:publicSourceWordSpelling(text.slice(start,end),spellingSurfaceVariants),surface:match[0],start,end})
 }
 return rows
}
function annotations(supplement=false){
 const reading=createLexicalReadingKeys({Analyzer,normalize:normalizeArabicSearch}),morphology=createLexicalSpellingAnalysis({Analyzer,normalize:normalizeArabicSearch})
 return word=>{
  const spelling=supplement?resolvePublicOriginalSpellingSupplement(word,normalizeArabicSearch):lexicalLookupSpelling(word,normalizeArabicSearch)
  if(spelling===null)return {roots:[],stems:[],keys:[],status:'unanalysed-arabic'}
  const r=reading(spelling),m=morphology(spelling)
  if(r.surface!==word.surface||m.surface!==word.surface)throw Error('public_lexical_surface')
  return {roots:m.roots,stems:m.stems,keys:r.keys,status:m.status}
 }
}
export function buildPublicBookLexicalArtifact(original,{originalArtifactBytes,spellingSupplement=false,spellingSurfaceVariants=false}={}){
 if(spellingSurfaceVariants&&(!spellingSupplement||original.contract!=='public-book-index/1'))throw Error('public_lexical_source_variants_requires_unscoped_supplement');
 const source=sourceRows(original),originalIdentity=originalArtifactIdentity(original,originalArtifactBytes),analyze=annotations(spellingSupplement),bySpelling=new Map(),words=[],rows=[]
 let positions=0
 for(const row of source){
  const indices=[]
  for(const token of tokens(row.text,spellingSurfaceVariants)){
   let id=bySpelling.get(publicSourceWordIdentity(token,spellingSurfaceVariants))
   if(id===undefined){id=words.length;words.push({spelling:token.spelling,surface:token.surface,...analyze(token)});bySpelling.set(publicSourceWordIdentity(token,spellingSurfaceVariants),id)}
   else if(words[id].surface!==token.surface)throw Error('public_lexical_spelling_collision')
   indices.push([id,token.start,token.end]);if(++positions>2000000)throw Error('public_lexical_position_budget')
  }
  const {text:_text,value:_value,_searchOffsets:_offsets,...anchor}=row.anchor
  rows.push({field:row.field,ordinal:row.ordinal,textSha256:digest(row.text),anchor,positions:indices})
 }
 const artifact={contract:'khizana-public-book-lexical-offline/1',bookId:original.bookId,generation:original.generation,sourceSha256:original.sourceSha256,...originalIdentity,...identities(),coverageMode:original.coverageMode,bodySourceIndexed:original.coverageMode==='text-and-headings',words,rows,positions,unanalysedReadingWords:words.filter(word=>!word.keys.length).length,unanalysedMorphologicalWords:words.filter(word=>!word.stems.length).length,runtimeAccepted:false,productionAccepted:false}
 if(spellingSupplement){artifact.contract='khizana-public-book-lexical-offline/2';artifact.spellingResolutionContract=PUBLIC_SPELLING_SUPPLEMENT_CONTRACT}
 if(spellingSurfaceVariants){artifact.contract='khizana-public-book-lexical-offline/4';artifact.wordIdentityContract=PUBLIC_SOURCE_WORD_VARIANT_IDENTITY}
 if(original.contract==='public-book-index-scoped/1'){
  if(!spellingSupplement||original.contentContract!=='khizana-public-book-structural-content/1')throw Error('public_lexical_scoped_original')
  artifact.contract='khizana-public-book-lexical-offline/3';artifact.contentContract=original.contentContract
 }
 if(Buffer.byteLength(JSON.stringify(artifact))>64000000)throw Error('public_lexical_artifact_budget')
 return artifact
}
export function verifyPublicBookLexicalArtifact(original,artifact,{originalArtifactBytes}={}){
 if(original.contract==='public-book-index-scoped/1'?(artifact.contract!=='khizana-public-book-lexical-offline/3'||artifact.contentContract!==original.contentContract||original.contentContract!=='khizana-public-book-structural-content/1'):artifact.contract==='khizana-public-book-lexical-offline/3')throw Error('public_lexical_scoped_original')
 const spellingSurfaceVariants=artifact?.contract==='khizana-public-book-lexical-offline/4'&&artifact.wordIdentityContract===PUBLIC_SOURCE_WORD_VARIANT_IDENTITY;
 if(artifact?.contract==='khizana-public-book-lexical-offline/4'&&!spellingSurfaceVariants)throw Error('public_lexical_source_variant_identity');
 const supplement=['khizana-public-book-lexical-offline/2','khizana-public-book-lexical-offline/3','khizana-public-book-lexical-offline/4'].includes(artifact?.contract)&&artifact.spellingResolutionContract===PUBLIC_SPELLING_SUPPLEMENT_CONTRACT
 const source=sourceRows(original),profile=identities(),originalIdentity=originalArtifactIdentity(original,originalArtifactBytes)
 if(!supplement&&artifact?.contract!=='khizana-public-book-lexical-offline/1'||artifact.bookId!==original.bookId||artifact.generation!==original.generation||artifact.sourceSha256!==original.sourceSha256||artifact.originalArtifactSha256!==originalIdentity.originalArtifactSha256||artifact.originalSerialization!==originalIdentity.originalSerialization||artifact.analysisIdentity!==profile.analysisIdentity||artifact.readingAnalysisIdentity!==profile.readingAnalysisIdentity||artifact.coverageMode!==original.coverageMode||artifact.bodySourceIndexed!==(original.coverageMode==='text-and-headings')||artifact.runtimeAccepted!==false||artifact.productionAccepted!==false||!Array.isArray(artifact.words)||!Array.isArray(artifact.rows)||artifact.rows.length!==source.length)throw Error('public_lexical_identity')
 if(Buffer.byteLength(JSON.stringify(artifact))>64000000)throw Error('public_lexical_artifact_budget')
 const analyze=annotations(supplement),seen=new Map();let positions=0,unanalysedReadingWords=0,unanalysedMorphologicalWords=0
 for(const row of source){
  const indices=[]
  for(const token of tokens(row.text,spellingSurfaceVariants)){
   let id=seen.get(publicSourceWordIdentity(token,spellingSurfaceVariants))
   if(id===undefined){
    id=seen.size;const expectedWord={spelling:token.spelling,surface:token.surface,...analyze(token)}
    if(JSON.stringify(expectedWord)!==JSON.stringify(artifact.words[id]))throw Error('public_lexical_independent_recomputation')
    if(!expectedWord.keys.length)unanalysedReadingWords++;if(!expectedWord.stems.length)unanalysedMorphologicalWords++
    seen.set(publicSourceWordIdentity(token,spellingSurfaceVariants),id)
   }
   else if(artifact.words[id].surface!==token.surface)throw Error('public_lexical_spelling_collision')
   indices.push([id,token.start,token.end]);if(++positions>2000000)throw Error('public_lexical_position_budget')
  }
  const {text:_text,value:_value,_searchOffsets:_offsets,...anchor}=row.anchor
  const expectedRow={field:row.field,ordinal:row.ordinal,textSha256:digest(row.text),anchor,positions:indices}
  // Independently recompute and compare the complete row, then release its
  // triples. Retaining all expected rows duplicates up to two million triples.
  const sourceIndex=row.field==='body'?row.ordinal:original.rows.length+row.ordinal
  if(JSON.stringify(expectedRow)!==JSON.stringify(artifact.rows[sourceIndex]))throw Error('public_lexical_independent_recomputation')
 }
 if(seen.size!==artifact.words.length||positions!==artifact.positions||unanalysedReadingWords!==artifact.unanalysedReadingWords||unanalysedMorphologicalWords!==artifact.unanalysedMorphologicalWords)throw Error('public_lexical_independent_recomputation')
 return {contract:spellingSurfaceVariants?'khizana-public-book-lexical-offline-acceptance/4':supplement?'khizana-public-book-lexical-offline-acceptance/2':'khizana-public-book-lexical-offline-acceptance/1',bookId:original.bookId,generation:original.generation,...originalIdentity,lexicalArtifactSha256:digest(artifact),...profile,words:seen.size,positions,allOriginalAnalysesRecomputed:true,allOriginalCoordinatesCompared:true,anchorsVerified:true,bodySourceIndexed:artifact.bodySourceIndexed,unanalysedReadingWords:artifact.unanalysedReadingWords,unanalysedMorphologicalWords:artifact.unanalysedMorphologicalWords,runtimeAccepted:false,productionAccepted:false}
}
