import test from 'node:test'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'

const job={book_id:'src-fixture',generation:3,lease_token:'lease-1'}
const sha='c'.repeat(64)
const proof={contract:'pdf-source-classification/1',sourceSha256:sha,parserVersion:'pdfjs-6.2.108/pdf-classifier-v1',kind:'scanned',pageCount:13,lowTextPages:13,ocrPending:true}
for(const prefix of ['alpha-publish','deployment/cloudflare']){
 const {attestPdfClassification:record}=await import('../'+prefix+'/functions/api/_public-book-pdf-policy.js')
 for(const counts of [true,false])test(prefix+' records PDF facts only with a current lease, count columns '+counts,async t=>{
  const sql=new DatabaseSync(':memory:')
  t.after(()=>sql.close())
  sql.exec(`CREATE TABLE public_book_index_facts(book_id TEXT PRIMARY KEY,generation INTEGER,pdf_kind TEXT,ocr_pending INTEGER,pdf_source_sha256 TEXT,pdf_generation INTEGER,updated_at INTEGER${counts?',source_page_count INTEGER,source_page_count_sha256 TEXT':''});
   CREATE TABLE public_book_index_jobs(book_id TEXT,generation INTEGER,lease_token TEXT,state TEXT,lease_until INTEGER);
   CREATE TABLE public_book_index_eligible(id TEXT,generation INTEGER,mime_type TEXT);
   INSERT INTO public_book_index_facts(book_id,generation) VALUES('src-fixture',3);
   INSERT INTO public_book_index_jobs VALUES('src-fixture',3,'lease-1','running',150);
   INSERT INTO public_book_index_eligible VALUES('src-fixture',3,'application/pdf');`)
  const db={prepare(query){const s=sql.prepare(query);return {bind(...a){return {first:async()=>s.get(...a)}}}}}
  const read=()=>sql.prepare('SELECT * FROM public_book_index_facts').get()
  assert.equal(await record(db,job,100,proof,sha),true)
  const good=read()
  assert.equal(good.pdf_kind,'scanned')
  assert.equal(good.pdf_source_sha256,sha)
  assert.equal(good.source_page_count,counts?13:undefined)
  assert.equal(good.source_page_count_sha256,counts?sha:undefined)
  for(const [next,time] of [[job,150],[{...job,generation:4},121],[{...job,lease_token:'old'},120]]){
   assert.equal(await record(db,next,time,{...proof,pageCount:14},sha),false)
  }
  await assert.rejects(record(db,job,110,proof,'d'.repeat(64)),/pdf_classification_invalid/)
  assert.deepEqual(read(),good)
 })
 test(prefix+' does not silently retry unrelated database failures',async()=>{
  let calls=0
  const db={prepare(){calls++;throw Error('database unavailable')}}
  await assert.rejects(record(db,job,100,proof,sha),/database unavailable/)
  assert.equal(calls,1)
 })
}
