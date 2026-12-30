import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import {extractFromDocx} from '../packages/ooxml-model/dist/index.js'
import {drainPublicBookIndex as current} from './public-book-index-runner.mjs'
const {zipSync,strToU8}=createRequire(new URL('../packages/ooxml-model/package.json',import.meta.url))('fflate')
const mime='application/vnd.openxmlformats-officedocument.wordprocessingml.document',target={bookId:'test-local',contentVersion:1}
const bytes=Buffer.from(zipSync({'[Content_Types].xml':strToU8('<Types/>'),'word/document.xml':strToU8('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>أبجد 123</w:t></w:r></w:p><w:p><w:r><w:t>آخر الكتاب</w:t></w:r></w:p></w:body></w:document>')}))
const hash=createHash('sha256').update(bytes).digest('hex'),texts=extractFromDocx(bytes).paragraphs.map(p=>p.text)
const map={totalPages:2,paragraphCount:2,nativeWordNotes:{sourceSha256:hash},paragraphs:texts.map((text,i)=>({text:text.normalize('NFD'),physicalPage:i+1,paragraphIndex:i}))}
test('source-bound Word comparison and safe diagnostics',async()=>{
async function check(name,run,mutate,expected,sourceHash=hash){
 const obj=structuredClone(map);mutate(obj);let error,rows;const ops=[]
 const summary=await run({target,pairOptions:null,gateway:async i=>{
  assert.deepEqual(i.target,target);ops.push(i.op)
  if(i.op==='claim')return{job:{book_id:target.bookId,target,mime,generation:1,lease_token:'local'}}
  if(i.op==='source')return{bytes,sourceSha256:sourceHash}
  if(i.op==='map')return{bytes:Buffer.from(JSON.stringify(obj)),sourceSha256:hash}
  if(i.op==='complete'){rows=i.extracted.rows;return{ok:true}}
  if(i.op==='fail'){error=i.code;return{}}
  throw Error('unexpected_op')
 }})
 assert.equal(error,expected,name)
 if(!expected){assert.equal(summary.ready,1);assert.deepEqual(rows.map(r=>r.text),texts);assert.deepEqual(rows.map(r=>r.pageIndex),[0,1])}
 else {assert.equal(summary.failed,1);assert(!ops.includes('complete'))}
 if(expected==='word_map_source_mismatch'&&run===current){assert.deepEqual(Object.keys(summary.wordMapDiagnostic),['sourceCount','mapCount','firstOff','sourceTextCount','mapTextCount','flags','sourceAt','mapAt','mapExtra','sourceExtra','mapBlank','sourceBlank','sourceBreaks','mapControls','kind','images','table','layout']);assert(Object.values(summary.wordMapDiagnostic).every(Number.isSafeInteger))}

}
const same=()=>{},mismatch='word_map_source_mismatch'
await check('candidate-nfd',current,same)
await check('unchanged',current,m=>m.paragraphs.forEach((p,i)=>p.text=texts[i]))
await check('wrong-source',current,same,'source_digest_mismatch','0'.repeat(64))
await check('wrong-map-binding',current,m=>m.nativeWordNotes.sourceSha256='0'.repeat(64),mismatch)
await check('missing-proof',current,m=>delete m.nativeWordNotes,mismatch)
await check('changed-number',current,m=>m.paragraphs[0].text+='4',mismatch)
await check('changed-word',current,m=>m.paragraphs[1].text='أول الكتاب',mismatch)
await check('duplicate-index',current,m=>m.paragraphs[1].paragraphIndex=0,'invalid_word_map')
await check('nonmonotone',current,m=>m.paragraphs.reverse(),mismatch)
await check('page-overflow',current,m=>m.paragraphs[0].physicalPage=3,'invalid_word_map')
})

test('complete ordered paragraph proof across layout breaks',async()=>{
 const {recoverWordMatch}=await import('./word-map-proof113.mjs')
 const source={paragraphs:[{text:'مطلع\nأول 123',runs:[]},{text:'',runs:[]},{text:'خاتمة',runs:[]}]}
 const dest={nativeWordLines:{sourceSha256:hash},paragraphs:['مطلع','أول 123','','خاتمة'].map((text,i)=>({text,paragraphIndex:i+1,physicalPage:i<2?1:2}))}
 const proof=(change,volume=false)=>{const m=structuredClone(dest);change(m);return recoverWordMatch(source,m,hash,volume)}
 assert.deepEqual(proof(()=>{}).indices,[0,0,3])
 for(const change of [
  m=>m.paragraphs[1].text='أول 124',m=>m.paragraphs[1].physicalPage=2,
  m=>m.paragraphs[2].text='حاشية',m=>m.paragraphs[1].paragraphIndex=5,
  m=>m.paragraphs[1].text='أول123',m=>m.paragraphs[1].text='أول 123.',
  m=>m.nativeWordLines.sourceSha256='1'.repeat(64),m=>m.paragraphs.pop()
 ])assert.equal(proof(change).indices,undefined)
 assert.equal(proof(()=>{},true).indices,undefined)
})
