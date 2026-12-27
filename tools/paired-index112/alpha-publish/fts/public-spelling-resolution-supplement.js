import {lexicalLookupSpelling} from './lexical-lookup-spelling.js'
export const PUBLIC_SPELLING_SUPPLEMENT_CONTRACT='khizana-public-original-spelling-resolution/2'
// Candidate supplement only: production/profile pins are deliberately untouched.
// Returning null means unanalysed original token, not a guessed multiword root.
export function resolvePublicOriginalSpellingSupplement(word,normalize){
 try{return lexicalLookupSpelling(word,normalize)}catch(error){
  if(error.message!=='lexical_lookup_spelling')throw error
  if(normalize(word.surface)===word.surface&&word.surface.normalize('NFKC')===word.spelling&&/\s/u.test(word.spelling)&&!/\s/u.test(word.surface))return null
  throw error
 }
}
