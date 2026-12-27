import {resolvePublicOriginalSpellingSupplement} from '../../fts/public-spelling-resolution-supplement.js';
export const PUBLIC_SOURCE_WORD_VARIANT_IDENTITY='khizana-public-original-spelling-surface-identity/4';
export function publicSourceWordIdentity(word,variantAware=false){if(typeof word?.spelling!=='string'||!word.spelling||typeof word.surface!=='string'||!word.surface)throw Error('public_source_word_identity');return variantAware?JSON.stringify([word.spelling,word.surface]):word.spelling}
export function publicSourceWordLookup(word,normalize){return resolvePublicOriginalSpellingSupplement(word,normalize)??word.surface}
// A different original spelling/surface pair may never silently share an SQL lookup address.
export function assertPublicSourceLookupIdentity(lookupOwners,word,normalize){const identity=publicSourceWordIdentity(word,true),lookup=publicSourceWordLookup(word,normalize),previous=lookupOwners.get(lookup);if(previous!==undefined&&previous!==identity)throw Error('public_source_word_lookup_collision');lookupOwners.set(lookup,identity);return lookup}

export function publicSourceWordSpelling(originalToken,variantAware=false){if(typeof originalToken!=='string'||!originalToken)throw Error('public_source_word_spelling');return variantAware?originalToken:originalToken.normalize('NFKC')}
