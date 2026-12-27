import {lexicalLookupSpelling} from './lexical-lookup-spelling.js'

// Supplementary resolution is a trusted deployment pin, never a query option.
export function validateBodySpellingResolution(value){
 const contract=value?.spellingResolutionContract,identity=value?.spellingResolutionIdentity
 if(contract===undefined&&identity===undefined)return false
 if(contract!=='khizana-original-spelling-resolution/2'||typeof identity!=='string'||!/^[a-f0-9]{64}$/u.test(identity))throw Error('body_spelling_resolution_identity')
 return true
}
export function resolveBodyOriginalSpelling(word,normalize,supplement){
 const extended=validateBodySpellingResolution(supplement)
 try{return lexicalLookupSpelling(word,normalize)}catch(error){
  if(!extended||error.message!=='lexical_lookup_spelling')throw error
  if(normalize(word.surface)===word.surface&&word.surface.normalize('NFKC')===word.spelling&&/\s/u.test(word.spelling)&&!/\s/u.test(word.surface))return null
  throw error
 }
}
