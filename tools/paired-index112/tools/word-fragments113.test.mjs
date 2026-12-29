import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {visibleWordPages113} from './word-fragments113.mjs'

const id='src-'+'a'.repeat(32),hash='b'.repeat(64)
const pair={mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',pages:4,ids:[id],coverProof:true,hash}
const index={rows:[{text:'عنوان 1 نص \uf055',pageIndex:0},{text:'فقرة تمتد',pageIndex:2}]}
const pages=['عنوان 1 نص \uf055','','فقرة تمتد','']
function source(){
 const p=(paragraphIndex,physicalPage,text)=>({paragraphIndex,physicalPage,text})
 return {totalPages:4,paragraphs:[p(1,1,'عنوان \x02 نص ('),p(2,3,'فقرة تمتد')],fragments:[p(1,1,'عنوان \x02'),p(1,2,'نص ('),p(2,3,'فقرة'),p(2,4,'تمتد')]}
}
function reader(map=source(),replace={}){
 const bytes=Buffer.from(JSON.stringify(map))
 const mapUrl='/api/account/books/'+id+'/file?wordMap=1'
 const wordBundle={totalPages:4,mapSha256:createHash('sha256').update(bytes).digest('hex'),sourceSha256:hash,mapBytes:bytes.length,mapUrl,...replace}
 return async (url,init)=>{
  assert.equal(init.redirect,'error');assert.equal(init.credentials,'omit');assert.equal(init.headers.authorization,undefined)
  if(url==='https://khzanah.com/api/library/published-books?id='+id)return Response.json({book:{id,sourceSha256:hash,wordBundle}})
  assert.equal(url,'https://khzanah.com'+mapUrl)
  return new Response(bytes)
 }
}
test('sparse Word paragraphs use the complete matching sequence without touching the index',async()=>{
 const copy=structuredClone(index)
 assert.deepEqual(await visibleWordPages113(pair,index,pages,reader()),['عنوان \x02','نص (','فقرة','تمتد'])
 assert.deepEqual(index,copy)
})
test('wrong owner, changed map, mixed text, ordering, missing fragments and numbering fail closed',async()=>{
 for(const patch of [{sourceSha256:'c'.repeat(64)},{mapUrl:'https://other.invalid/'},{totalPages:5}]){
  assert.equal(await visibleWordPages113(pair,index,pages,reader(undefined,patch)),pages)
 }
 for(const mutate of [m=>m.fragments.reverse(),m=>m.fragments.pop(),m=>m.fragments[0].text+='أ',m=>m.fragments[1].physicalPage=5,m=>m.paragraphs[0].text='أخرى',m=>m.nativeWordNotes={sourceSha256:'x'}]){
  const m=source();mutate(m)
  assert.equal(await visibleWordPages113(pair,index,pages,reader(m)),pages)
 }
 const stale=structuredClone(index);stale.rows[0].text=stale.rows[0].text.replace('1','2')
 assert.equal(await visibleWordPages113(pair,stale,pages,reader()),pages)
 await assert.rejects(visibleWordPages113(pair,index,pages,reader(undefined,{mapSha256:'c'.repeat(64)})),/source_digest_mismatch/)
})
test('complete, non-Word, volume and unverified maps never request the public reader',async()=>{
 const no=()=>assert.fail('unexpected read')
 for(const patch of [{mime:'text/plain'},{coverProof:false},{sourceSetSha256:hash},{ids:['../book']}]){
  assert.equal(await visibleWordPages113({...pair,...patch},index,pages,no),pages)
 }
 const full=['a','b','c','d']
 assert.equal(await visibleWordPages113(pair,index,full,no),full)
})
