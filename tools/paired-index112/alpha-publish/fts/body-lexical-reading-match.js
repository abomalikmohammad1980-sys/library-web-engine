import {intersectLexicalReadingKeys} from '../../packages/search/src/lexical_reading_keys.js'
import {matchOriginalBodyLexical,iterateOriginalBodyLexical} from './body-lexical-original-match.js'

// Versioned original-text verification for typed root/non-derived readings.
// No roots-only corpus/provider may treat this as an accepted generation.
export function matchOriginalBodyReadings({groups,analyzeSpelling,...request}){
 if(!Array.isArray(groups)||!groups.length||groups.length>12||typeof analyzeSpelling!=='function')throw Error('body_reading_request')
 const encode=key=>`${key.kind}:${key.value}`
 for(const group of groups){intersectLexicalReadingKeys([],group);if(group.length>64)throw Error('body_reading_alternative_limit')}
 return matchOriginalBodyLexical({...request,mode:'root',groups:groups.map(group=>group.map(encode)),analyzeSpelling:spelling=>{
  const result=analyzeSpelling(spelling)
  intersectLexicalReadingKeys(result?.keys,groups[0])
  return {roots:result.keys.map(encode)}
 }})
}

export function iterateOriginalBodyReadings({groups,analyzeSpelling,...request}){
 if(!Array.isArray(groups)||!groups.length||groups.length>12||typeof analyzeSpelling!=='function')throw Error('body_reading_request')
 const encode=key=>`${key.kind}:${key.value}`
 for(const group of groups){intersectLexicalReadingKeys([],group);if(group.length>64)throw Error('body_reading_alternative_limit')}
 return iterateOriginalBodyLexical({...request,mode:'root',groups:groups.map(group=>group.map(encode)),analyzeSpelling:spelling=>{
  const result=analyzeSpelling(spelling)
  intersectLexicalReadingKeys(result?.keys,groups[0])
  return {roots:result.keys.map(encode)}
 }})
}
