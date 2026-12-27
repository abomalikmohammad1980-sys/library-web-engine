// Some original one-character ligatures expand to a phrase under NFKC (ﷺ).
// Keep the accepted lookup surface and original matching semantics; never turn
// that one indexed token into several invented positions or a guessed title.
export function lexicalLookupSpelling(word,normalize){
 if(typeof word?.spelling!=='string'||typeof word.surface!=='string'||typeof normalize!=='function')throw Error('lexical_lookup_spelling')
 if(normalize(word.spelling)===word.surface)return word.spelling
 if([...word.surface].length===1&&/^\p{L}$/u.test(word.surface)&&word.spelling===word.surface.normalize('NFKC'))return word.surface
 throw Error('lexical_lookup_spelling')
}
