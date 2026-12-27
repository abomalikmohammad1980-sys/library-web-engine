const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
const fail=()=>{throw Error('invalid_word_digit_proof')}
/** Validate before any font decoding. The surrounding bundle verifies all three source artifacts. */
export async function validateWordDigitProof(proof,manifest,nativeFonts,digest){
 if(proof===undefined)return
 if(!proof||proof.contract!=='khizana-word-digit-fonts/1'||proof.sourceSha256!==manifest.sourceSha256||proof.pdfSha256!==manifest.pdfSha256||proof.totalPages!==manifest.totalPages||!['word-window-20261007-native-v3','word-window-20261009-native-v4'].includes(manifest.renderer)||!Array.isArray(proof.faces)||proof.faces.length>200000||!Array.isArray(nativeFonts))return fail()
 const fonts=proof.fonts??{}
 if(typeof fonts!=='object'||Array.isArray(fonts)||Object.keys(fonts).some(k=>!hash(k)))return fail()
 const checked=new Map()
 for(const f of proof.faces){
  if(!f||!Number.isSafeInteger(f.physicalPage)||f.physicalPage<1||f.physicalPage>proof.totalPages||f.scriptSlot!=='effective'||!hash(f.sourceFontSha256)||!hash(f.pdfFontSha256)||!/^Khizana Digits [a-f0-9]{20}$/.test(f.alias)||!['normal','700'].includes(f.weight)||!['normal','italic'].includes(f.style)||!Array.isArray(f.observations)||f.observations.length<1||f.observations.length>1000||f.observations.some(o=>!Number.isSafeInteger(o.digit)||o.digit<0||o.digit>9||!Number.isSafeInteger(o.glyphId)||o.glyphId<0||o.glyphId>65535||!['hindi','latin','unproven'].includes(o.shape)))return fail()
  if(!nativeFonts.some(n=>n.family===f.sourceFamily&&n.alias===f.sourceAlias&&n.sourceSha256===f.sourceFontSha256&&n.weight===f.weight&&n.style===f.style))return fail()
  const data=f.pdfFontData??fonts[f.pdfFontSha256]
  if(typeof data!=='string'||data.length<16||data.length>16*1024*1024||!/^[A-Za-z0-9+/]*={0,2}$/.test(data)||data.length%4)return fail()
  if(checked.has(f.pdfFontSha256)){if(checked.get(f.pdfFontSha256)!==data)return fail();continue}
  const raw=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
  if(raw.length<12||raw[0]!==0||raw[1]!==1||raw[2]!==0||raw[3]!==0||await digest(new File([raw],'source.ttf'))!==f.pdfFontSha256)return fail()
  checked.set(f.pdfFontSha256,data)
 }
}
