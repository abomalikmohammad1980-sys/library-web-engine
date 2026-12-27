// Hamza seating may change in the reconstructed surface when a suffix is
// attached. Accept that analysis only when its WHOLE surface agrees with the
// original letters; never fold hamza seats or invent a stem/root.
const letters=value=>value.normalize('NFC').replace(/[\u064B-\u0652\u0670\u0640]/gu,'')
export function analyzerMarkOrder(word){
 if(typeof word!=='string')throw Error('morphology_surface_word')
 // Farahidi's compatibility parser expects shadda before its vowel. Moving
 // that mark preserves every code point and does not alter original content.
 return word.replace(/[\u064B-\u0652]+/gu,marks=>[...marks].filter(mark=>mark==='\u0651').join('')+[...marks].filter(mark=>mark!=='\u0651').join(''))
}
export function createSurfaceValidatedAnalyzer(Analyzer){
 if(typeof Analyzer!=='function')throw Error('morphology_surface_dependencies')
 const analyzer=new Analyzer()
 if(typeof analyzer.filtreHamza!=='function'||typeof analyzer.analyze!=='function')throw Error('morphology_surface_dependencies')
 const original=analyzer.filtreHamza.bind(analyzer)
 const analyze=analyzer.analyze.bind(analyzer)
 analyzer.analyze=word=>analyze(analyzerMarkOrder(word))
 analyzer.filtreHamza=(word,rows)=>{
  if(typeof word!=='string'||!Array.isArray(rows))throw Error('morphology_surface_analysis')
  const retained=new Set(original(word,rows))
  const expected=letters(word)
  return rows.filter(row=>retained.has(row)||typeof row?.voweledWord==='string'&&letters(row.voweledWord)===expected)
 }
 return analyzer
}
