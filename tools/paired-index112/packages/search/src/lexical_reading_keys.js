import {createSurfaceValidatedAnalyzer} from './morphology_surface_guard.js'

// A separate, versionable reading contract. Never add these keys to a corpus
// bearing the earlier roots-only analysis identity without a new acceptance.
export function createLexicalReadingKeys({Analyzer,normalize}){
 if(typeof normalize!=='function')throw Error('lexical_reading_dependencies')
 const analyzer=createSurfaceValidatedAnalyzer(Analyzer)
 return spelling=>{
  if(typeof spelling!=='string'||!spelling||spelling.length>4096)throw Error('lexical_reading_spelling')
  const surface=normalize(spelling)
  if(!surface||/\s/u.test(surface))throw Error('lexical_reading_surface')
  const keys=new Map()
  const add=(kind,raw)=>{
   if(typeof raw!=='string'||!raw||raw==='-'||raw==='#')return
   const value=normalize(raw)
   if(value&&!/\s/u.test(value))keys.set(`${kind}:${value}`,{kind,value})
  }
  const readings=analyzer.analyze(spelling)
  for(const reading of readings){
   if(typeof reading.root==='string'&&reading.root&&reading.root!=='-'&&reading.root!=='#')add('root',reading.root)
   // Only an explicit analyzer reading proves a non-derived word. Empty,
   // missing or failed root analysis is not permission for literal fallback.
   else if(reading.root==='-'||reading.root==='#')add('literal-stem',reading.stem)
  }
  return {surface,keys:[...keys.values()].sort((a,b)=>a.kind.localeCompare(b.kind)||a.value.localeCompare(b.value)),readings:readings.length}
 }
}

export function intersectLexicalReadingKeys(candidate,wanted){
 const validate=keys=>Array.isArray(keys)&&keys.length<=128&&keys.every(key=>key&&['root','literal-stem'].includes(key.kind)&&typeof key.value==='string'&&key.value.length>0&&key.value.length<=256&&!/\s/u.test(key.value))
 if(!validate(candidate)||!validate(wanted)||!wanted.length)throw Error('lexical_reading_keys')
 const wantedKeys=new Set(wanted.map(key=>`${key.kind}:${key.value}`))
 return candidate.some(key=>wantedKeys.has(`${key.kind}:${key.value}`))
}

export function createLexicalReadingQuery({Analyzer,normalize,analysisIdentity}){
 if(!/^[a-f0-9]{64}$/u.test(analysisIdentity??''))throw Error('lexical_reading_identity')
 const analyze=createLexicalReadingKeys({Analyzer,normalize})
 return ({query,expectedAnalysisIdentity})=>{
  if(expectedAnalysisIdentity!==analysisIdentity)throw Error('lexical_reading_identity_mismatch')
  if(typeof query!=='string'||!query.trim()||query.length>256)throw Error('lexical_reading_query_limit')
  const words=query.trim().split(/\s+/u)
  if(words.length>12)throw Error('lexical_reading_query_limit')
  const groups=words.map(word=>analyze(word).keys)
  if(groups.some(group=>!group.length||group.length>128))throw Error('lexical_reading_unavailable')
  return {contract:'khizana-lexical-reading-query/1',analysisIdentity,originalQuery:query.trim(),groups}
 }
}
