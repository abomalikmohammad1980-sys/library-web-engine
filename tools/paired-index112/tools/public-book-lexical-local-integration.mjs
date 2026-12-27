import {createHash} from 'node:crypto'
import {preparePublicBookLexicalBounded} from './public-book-lexical-prepare-bounded.mjs'
import {createPublicBookLexicalOfflineSearch} from './public-book-lexical-search-offline.mjs'

// Supplemental local contract. No modification to public-book-index/1, SQL,
// publication receipts, original assets, or permanent Word preparation.
export async function integratePublicBookLexicalLocally({bytes,env={},readCurrent,prepare=preparePublicBookLexicalBounded}){
 if(env.PUBLIC_BOOK_LEXICAL_LOCAL_ENABLED!=='true')return {enabled:false}
 if(typeof readCurrent!=='function'||!(bytes instanceof Uint8Array)||bytes.byteLength<1||bytes.byteLength>16000000)throw Error('public_lexical_local_input')
 const originalBytes=Buffer.from(bytes),original=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(originalBytes)),sha=createHash('sha256').update(originalBytes).digest('hex')
 const fence=async revision=>{
  const current=await readCurrent(original.bookId)
  if(current?.public!==true||current.bookId!==original.bookId||current.generation!==original.generation||current.sourceSha256!==original.sourceSha256||current.originalArtifactSha256!==sha||typeof current.revision!=='string'||!current.revision||revision!==undefined&&current.revision!==revision)throw Error('public_lexical_current_generation')
  return current.revision
 }
 const revision=await fence(),{artifact,proof}=await prepare(originalBytes)
 // Recompute at the local import boundary; a preparer-supplied acceptance flag
 // is never sufficient to admit positions or analyses.
 const search=createPublicBookLexicalOfflineSearch({original,artifact,originalArtifactBytes:originalBytes,readCurrent})
 if(proof?.originalArtifactSha256!==sha||proof?.bookId!==original.bookId||proof?.generation!==original.generation||proof?.analysisIdentity!==artifact.analysisIdentity||proof?.readingAnalysisIdentity!==artifact.readingAnalysisIdentity||proof?.allOriginalAnalysesRecomputed!==true||proof?.allOriginalCoordinatesCompared!==true||proof?.anchorsVerified!==true||proof?.runtimeAccepted!==false||proof?.productionAccepted!==false)throw Error('public_lexical_local_proof')
 await fence(revision)
 return {enabled:true,receipt:{contract:'khizana-public-book-lexical-local-integration/1',bookId:original.bookId,generation:original.generation,originalArtifactSha256:sha,revision,proof:structuredClone(proof),runtimeAccepted:false,productionAccepted:false,cloudWrites:0},search}
}
