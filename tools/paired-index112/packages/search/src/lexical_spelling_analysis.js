import {createSurfaceValidatedAnalyzer} from './morphology_surface_guard.js'

// One implementation for corpus annotation and query analysis. Original
// spelling remains authoritative; no rootless word is assigned a guessed root
// or silently indexed as an analyzed stem merely because it matches itself.
export function createLexicalSpellingAnalysis({Analyzer,normalize}){
 if(typeof normalize!=='function')throw Error('lexical_analysis_dependencies')
 const analyzer=createSurfaceValidatedAnalyzer(Analyzer)
 const values=items=>[...new Set(items.filter(item=>typeof item==='string'&&item&&item!=='-'&&item!=='#').map(normalize).filter(value=>value&&!value.includes(' ')))].sort()
 return spelling=>{
  if(typeof spelling!=='string'||!spelling||spelling.length>4096)throw Error('lexical_analysis_spelling')
  const surface=normalize(spelling)
  if(!surface||surface.includes(' '))throw Error('lexical_analysis_surface')
  const analyses=analyzer.analyze(spelling)
  const roots=values(analyses.map(row=>row.root))
  const stems=analyses.length?values([surface,...analyses.map(row=>row.stem)]):[]
  const status=analyses.length?'analyzed':/\p{Script=Arabic}/u.test(spelling)?'unanalysed-arabic':'literal-non-arabic'
  return {surface,roots,stems,status,analyses:analyses.length}
 }
}
