import test from 'node:test'
import assert from 'node:assert/strict'
import {ingestionGateway} from './public-book-index-runner.mjs'
import {afterIndex113} from './reader-pair-after-index113.mjs'
const target={bookId:'src-fixture',contentVersion:'v1'}
const body=(data,code=200)=>new Response(JSON.stringify(data),{status:code})
const runner=(fn,wait=async()=>{})=>ingestionGateway({},async(_,request)=>fn(JSON.parse(request.body)),wait)
test('check resumes once and emits one decision for the locked target',async()=>{
 const received=[],pauses=[],writes=[]
 const gateway=runner(data=>{received.push(data);if(received.length===1)throw Error('offline');return received.length===2?body({},503):body({needed:true})},async delay=>pauses.push(delay))
 await afterIndex113({config:{target},gateway,mode:'check',write:s=>writes.push(s)})
 assert.deepEqual(received,Array(3).fill({op:'pair-check',target}))
 assert.deepEqual(writes,['needed=true\n']);assert.equal(pauses.length,2)
})
test('partial scan body never enters the next read',async()=>{
 let n=0
 const gateway=runner(()=>++n===1?new Response(new ReadableStream({start(c){c.enqueue(new Uint8Array([7]))},pull(c){c.error(Error('broken'))}})):new Response(new Uint8Array([4,3])))
 const actual=await gateway({op:'pair-read',target,kind:'pdf'},true)
 assert.equal(n,2);assert.deepEqual([...actual.bytes],[4,3])
})
test('resending a checkpoint freezes the original revision, lease, position and compressed bytes',async()=>{
 const received=[],input={op:'pair-progress',target:{...target},phase:'primary',cursor:128,pair:{lease:'lease',fingerprint:'first'},payload:'YQ=='},copy=structuredClone(input)
 const g=runner(data=>{received.push(data);return received.length===1?body({},429):body({digest:'saved'})},async()=>{input.pair.lease='new';input.target.contentVersion='v2';input.cursor++;input.payload='Yg=='})
 assert.deepEqual(await g(input),{digest:'saved'});assert.deepEqual(received,[copy,copy])
})
test('permanent errors, identity changes, claim, completion and unrelated requests never replay',async()=>{
 for(const [op,status] of [['pair-next',503],['pair-finish',500],['claim',502],['complete',500],['pair-read',401],['pair-read',403],['pair-read',404],['pair-progress',409],['pair-read',422]]){
  let n=0
  await assert.rejects(runner(()=>{n++;return body({},status)})({op,target}),new RegExp('gateway_'+op+'_'+status))
  assert.equal(n,1)
 }
})
test('persistent outages stop after three attempts',async()=>{
 let n=0
 await assert.rejects(runner(()=>{n++;throw new DOMException('timed out','TimeoutError')})({op:'pair-progress',target}),/gateway_pair-progress_transport_timeout/)
 assert.equal(n,3)
})
import {createHash} from 'node:crypto'
test('a dropped PDF response preserves the page shift and commits the map once',async()=>{
 const lines=['كتاب الصيام من أول النهار إلى الليل وأحكام المسافر','في بيان زكاة الذهب والفضة ومقدار النصاب','وصف الحج ومناسك العمرة وطواف الوداع']
 const hash=b=>createHash('sha256').update(b).digest('hex')
 const primary=hash(lines.join('\f')),pdf=Buffer.from('fixture-scan')
 const index=Buffer.from(JSON.stringify({contract:'public-book-index/1',bookId:target.bookId,sourceSha256:primary,generation:4,coverageMode:'text-and-headings',rows:lines.map((text,pageIndex)=>({pageIndex,text}))}))
 const job={ids:[target.bookId,'src-scan',''],hash:primary,pdfHash:hash(pdf),manifest:hash(index),mime:'text/plain',generation:4,lease:'one'}
 let claims=0,reads=0,commits=[]
 const gateway=runner(input=>{
  assert.deepEqual(input.target,target)
  if(input.op==='pair-next')return body({job:claims++?null:job})
  assert.deepEqual(input.pair,job)
  if(input.op==='pair-finish'){commits.push(input);return body({status:'ready'})}
  assert.equal(input.op,'pair-read')
  if(input.kind==='pdf'&&reads++===0)throw new Error('temporary')
  const file=input.kind==='index'?index:pdf
  return new Response(file,{headers:{'X-Source-Sha256':hash(file)}})
 })
 const summary=await afterIndex113({config:{target},gateway,mode:'match',options:{scan:async()=>[[],...lines.map(t=>[t])]}})
 assert.deepEqual(summary,{ready:1,distinct:0,retry:0})
 assert.equal(reads,2);assert.equal(claims,2);assert.equal(commits.length,1)
 assert.deepEqual(commits[0].map.forward,[2,3,4])
 assert.deepEqual(commits[0].map.reverse,[null,1,2,3])
})
