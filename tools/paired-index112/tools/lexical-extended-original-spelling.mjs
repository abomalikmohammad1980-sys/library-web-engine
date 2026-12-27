import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {lexicalLookupSpelling} from '../alpha-publish/fts/lexical-lookup-spelling.js'
export const spellingResolutionContract='khizana-original-spelling-resolution/2'
export function resolveExtendedOriginalSpelling(word,normalize){
 try{return lexicalLookupSpelling(word,normalize)}catch(error){
  if(error.message!=='lexical_lookup_spelling')throw error
  if(typeof word?.spelling!=='string'||typeof word.surface!=='string'||typeof normalize!=='function')throw error
  // Extend only the previously rejected NFKC ligature domain. Never change an
  // existing successful lookup, split a corpus token, or fabricate readings.
  if(normalize(word.surface)===word.surface&&word.surface.normalize('NFKC')===word.spelling&&/\s/u.test(word.spelling)&&!/\s/u.test(word.surface))return word.surface
  throw error
 }
}

export function spellingResolutionIdentity(){return createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex')}
export function spellingResolutionProof(receipt){
 if(receipt.spellingResolutionContract===undefined&&receipt.spellingResolutionIdentity===undefined)return {}
 if(receipt.spellingResolutionContract!==spellingResolutionContract||receipt.spellingResolutionIdentity!==spellingResolutionIdentity())throw Error('spelling_resolution_identity')
 return {spellingResolutionContract,spellingResolutionIdentity:receipt.spellingResolutionIdentity}
}
