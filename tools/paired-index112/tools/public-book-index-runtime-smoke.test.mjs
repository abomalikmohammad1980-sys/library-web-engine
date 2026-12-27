// Clean-checkout runtime proof: generated fixtures only, no account/Cloudflare I/O.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync,readdirSync} from 'node:fs'
import {extractPublicBookBounded} from './public-book-index-executor.mjs'
import {extractFromDocx} from '../packages/ooxml-model/dist/index.js'
const modelRequire=createRequire(new URL('../packages/ooxml-model/package.json',import.meta.url))
const {zipSync,strToU8}=modelRequire('fflate')

test('workflows using this runtime install the reviewed server modules before starting ingestion',async()=>{
 const {restore}=await import('./public-book-index-runtime/restore.mjs')
 await restore({checkOnly:true})
 // The published wrapper installs this nested runtime for production only.
 // The standalone source tree owns all four jobs.
 const nested=new URL('../',import.meta.url).pathname.endsWith('/tools/paired-index112/')
 const dir=new URL(nested?'../../../.github/workflows/':'../.github/workflows/',import.meta.url)
 const jobs=[['',2],['-targeted',1],['-production',1]]
 if(nested){
  const users=readdirSync(dir).filter(name=>/\.ya?ml$/.test(name)&&/^\s*working-directory:\s*tools\/paired-index112\s*$/m.test(readFileSync(new URL(name,dir),'utf8')))
  assert.deepEqual(users,['public-book-ingestion-production.yml'])
 }
 for(const [suffix,count] of jobs){
  const job=readFileSync(new URL('public-book-ingestion'+suffix+'.yml',dir),'utf8')
  if(nested&&suffix!=='-production'){
   assert.ok(!job.includes('tools/paired-index112'))
   continue
  }
  const cmd='node tools/public-book-index-runtime/restore.mjs'
  assert.equal(job.split(cmd).length-1,count,suffix)
  assert.ok(job.lastIndexOf(cmd)<job.indexOf('node tools/public-book-index-runner.mjs'))
  if(suffix){
   assert.ok(job.indexOf('node tools/public-book-index-runner.mjs')<job.indexOf('node tools/reader-pair-after-index113.mjs check'))
   assert.ok(job.indexOf('node tools/reader-pair-after-index113.mjs match')>job.indexOf('node tools/reader-pair-after-index113.mjs check'))
  }
 }
 const {afterIndex113}=await import('./reader-pair-after-index113.mjs')
 const target={bookId:'src-test',contentVersion:1}
 let output=''
 const gateway=async input=>{assert.deepEqual(input,{op:'pair-check',target});return {needed:true}}
 await afterIndex113({config:{target},gateway,mode:'check',write:s=>{output+=s}})
 assert.equal(output,'needed=true\n')
})
test('clean runtime imports and parses UTF8 text',async()=>{
 assert.equal(process.env.PUBLIC_BOOK_INDEX_RUNNER_TOKEN,undefined)
 const out=await extractPublicBookBounded({mime:'text/plain; charset=utf-8',bytes:Buffer.from('نص أول\n\nنص ثان')})
 assert.deepEqual(out.rows.map(r=>r.text),['نص أول','نص ثان'])
})
test('clean runtime resolves pinned jsdom and preserves actual Markdown bookmarks',async()=>{
 const out=await extractPublicBookBounded({mime:'text/markdown',bytes:Buffer.from('# عنوان\n\nمتن موثق\n\n<script>UNTRUSTED_SCRIPT</script>')})
 assert.deepEqual(out.headings.map(h=>h.bookmark),['md-عنوان'])
 assert.ok(!JSON.stringify(out).includes('UNTRUSTED_SCRIPT'))
})
test('clean runtime uses explicitly built Word model and source-bound page map',async()=>{
 const bytes=zipSync({'[Content_Types].xml':strToU8('<Types/>'),'word/document.xml':strToU8('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:r><w:t>عنوان صحيح</w:t></w:r></w:p><w:p><w:r><w:t>نص محفوظ</w:t></w:r></w:p></w:body></w:document>')})
 const paragraphs=extractFromDocx(bytes).paragraphs.map(p=>({paragraphIndex:p.index,text:p.text,physicalPage:1}))
 const out=await extractPublicBookBounded({mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',bytes,map:{totalPages:1,paragraphCount:paragraphs.length,paragraphs}})
 assert.equal(out.rows.length,2);assert.deepEqual(out.headings.map(h=>h.value),['عنوان صحيح'])
})
test('clean platform PDF runtime uses only generated bookmark, not page body',async()=>{
 const appRequire=createRequire(new URL('../app/package.json',import.meta.url)),{PDFDocument,PDFName,PDFString}=appRequire('pdf-lib')
 const pdf=await PDFDocument.create(),page=pdf.addPage();page.drawText('BODY_MUST_NOT_BE_INDEXED')
 const outlines=pdf.context.obj({Type:'Outlines'}),root=pdf.context.register(outlines)
 const item=pdf.context.obj({Title:PDFString.of('Bookmark'),Parent:root,Dest:[page.ref,PDFName.of('Fit')]}),ref=pdf.context.register(item)
 outlines.set(PDFName.of('First'),ref);outlines.set(PDFName.of('Last'),ref);outlines.set(PDFName.of('Count'),pdf.context.obj(1));pdf.catalog.set(PDFName.of('Outlines'),root)
 const out=await extractPublicBookBounded({mime:'application/pdf',bytes:await pdf.save()})
 assert.deepEqual(out.rows,[]);assert.deepEqual(out.headings,[{value:'Bookmark',pageIndex:0}])
})

test('clean platform PDF ignores obsolete native flag and emits bookmarks plus classification only',async()=>{
 const appRequire=createRequire(new URL('../app/package.json',import.meta.url)),{PDFDocument}=appRequire('pdf-lib')
 const pdf=await PDFDocument.create();pdf.addPage().drawText('NATIVE_TEXT_WITH_MORE_THAN_TWENTY_CHARACTERS')
 const out=await extractPublicBookBounded({mime:'application/pdf',bytes:await pdf.save(),PDF_TEXT_INDEXING:'true'})
 assert.deepEqual(out.rows,[]);assert.equal(out.pdfClassification.kind,'text');assert.equal(out.coverageMode,'pdf-bookmarks-only');assert.deepEqual(out.headings,[])
})

test('plain text search rows and the page matcher agree on explicit breaks and ordinary paragraphs',async()=>{
 const {indexPages}=await import('./automatic-pairs113.mjs')
 const {plainTextPages}=await import('../app/src/text_import.ts')
 for(const text of ['أول\n\nتتمة\fثان\f\fرابع', Array.from({length:37},(_,i)=>'نص '+i).join('\n\n')]){
  const {rows,coverageMode}=await extractPublicBookBounded({mime:'text/plain; charset=utf-8',bytes:Buffer.from(text)})
  const expected=plainTextPages(text)
  const pages=indexPages({contract:'public-book-index/1',bookId:'source',sourceSha256:'sha',generation:2,coverageMode,rows},{ids:['source'],hash:'sha',generation:2,mime:'text/plain'})
  assert.deepEqual(pages,expected.map(ps=>ps.join('\n')))
  assert.deepEqual(rows.map(r=>r.pageIndex),expected.flatMap((ps,i)=>ps.map(()=>i)))
 }
})

test('a blank final printed leaf survives the index round trip without fake search hits',async()=>{
 const {indexPages}=await import('./automatic-pairs113.mjs')
 const job={ids:['book'],hash:'sha',generation:7,mime:'text/plain'}
 const data=await extractPublicBookBounded({mime:'text/plain; charset=utf-8',bytes:Buffer.from('\fأول\f\fآخر\f\f  \n')})
 const index=JSON.parse(JSON.stringify({...data,contract:'public-book-index/1',bookId:'book',sourceSha256:'sha',generation:7}))
 assert.equal(index.rows.length,2)
 assert.deepEqual(indexPages(index,job),['','أول','','آخر','',''])
 assert.deepEqual(indexPages(index,{...job,pages:5}),[])
 for(const bad of [0,2,1.5,'6',50001])assert.deepEqual(indexPages({...index,textPageCount:bad},job),[])
})
