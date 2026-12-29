import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const {zipSync,strToU8}=createRequire(new URL('../app/package.json',import.meta.url))('fflate')
import {extractPublicEpub} from './public-book-index-epub.mjs'
import {extractPublicBookBounded} from './public-book-index-executor.mjs'
const fixture=(version=2,href='two.xhtml#heading')=>{
 const files={mimetype:'application/epub+zip','META-INF/container.xml':'<container><rootfile full-path="OPS/book.opf"/></container>','OPS/book.opf':`<package><metadata><dc:title>كتاب عربي</dc:title></metadata><manifest><item id="one" href="one.xhtml" media-type="application/xhtml+xml"/><item id="two" href="two.xhtml" media-type="application/xhtml+xml"/>${version===3?'<item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>':version===2?'<item id="toc" href="toc.ncx" media-type="application/x-dtbncx+xml"/>':''}</manifest><spine><itemref idref="one"/><itemref idref="two"/></spine></package>`,'OPS/one.xhtml':'<html><body><h1>أول</h1><p>متن عربي أول</p><script>danger()</script></body></html>','OPS/two.xhtml':'<html><body><h1 id="heading">ثان</h1><p>متن عربي ثان</p></body></html>','OPS/toc.ncx':`<ncx><navMap><navPoint><navLabel><text>عنوان أصلي</text></navLabel><content src="${href}"/></navPoint></navMap></ncx>`,'OPS/nav.xhtml':`<html><body><nav epub:type="toc"><ol><li><a href="${href}">عنوان أصلي</a></li></ol></nav></body></html>`}
 return zipSync(Object.fromEntries(Object.entries(files).map(([k,v])=>[k,strToU8(v)])))
}
test('EPUB2 native NCX and EPUB3 native nav preserve chapter reader anchors',()=>{
 for(const version of [2,3]){const result=extractPublicEpub(fixture(version));assert.equal(result.rows.length,2);assert.match(result.rows[0].text,/متن عربي أول/);assert.doesNotMatch(result.rows[0].text,/danger/);assert.deepEqual(result.headings,[{value:'عنوان أصلي',pageIndex:1,volumeIndex:0}])}
})
test('missing native TOC never fabricates chapter-title headings',()=>{assert.deepEqual(extractPublicEpub(fixture(0)).headings,[])})
test('external or missing EPUB3 TOC destinations fail closed',()=>{
 assert.throws(()=>extractPublicEpub(fixture(3,'https://evil.test/two.xhtml')),/epub_external_navigation/)
 assert.throws(()=>extractPublicEpub(fixture(3,'missing.xhtml')),/epub_navigation_target_missing/)
})
test('actual bounded extraction worker accepts EPUB and emits the same contract',async()=>{
 const result=await extractPublicBookBounded({mime:'application/epub+zip',bytes:fixture(2)})
 assert.equal(result.coverageMode,'text-and-headings');assert.equal(result.headings[0].pageIndex,1)
})

test('indexing large illustrated EPUBs skips raster inflation but preserves spine positions and navigation',async()=>{
 const {unzipSync}=createRequire(new URL('../app/package.json',import.meta.url))('fflate')
 const {openEpub}=await import('../app/src/epub_import.ts')
 const files=unzipSync(fixture(3))
 // Stored image bytes exceed the former 20 MiB transport limit. A second,
 // highly compressible image takes total expanded size above 32 MiB.
 files['OPS/art/photo.jpg']=[new Uint8Array(21*1024*1024),{level:0}]
 files['OPS/art/diagram.png']=new Uint8Array(12*1024*1024)
 const bytes=zipSync(files)
 assert(bytes.byteLength>20*1024*1024)
 const forIndex=openEpub(bytes,'pages.epub','index')
 assert.equal(forIndex.files['OPS/art/photo.jpg'],undefined)
 assert.equal(forIndex.files['OPS/art/diagram.png'],undefined)
 const parsed=await extractPublicBookBounded({mime:'application/epub+zip',bytes})
 assert.deepEqual(parsed,extractPublicEpub(fixture(3)))
 const reader=openEpub(bytes,'pages.epub')
 assert.equal(reader.files['OPS/art/photo.jpg'].length,21*1024*1024)
 assert.equal(reader.files['OPS/art/diagram.png'].length,12*1024*1024)
})
test('EPUB-only transport allowance retains archive, non-image, path and PDF profile guards',async()=>{
 const {publicBookSourceLimitV1}=await import('../alpha-publish/functions/api/_public-book-pdf-preparation-v1.js')
 const {unzipSync}=createRequire(new URL('../app/package.json',import.meta.url))('fflate')
 const files=unzipSync(fixture(3))
 assert.equal(publicBookSourceLimitV1('APPLICATION/EPUB+ZIP; charset=utf-8'),50*1024*1024)
 for(const type of ['application/pdf','text/plain','application/octet-stream'])assert.equal(publicBookSourceLimitV1(type),20*1024*1024)
 assert.throws(()=>publicBookSourceLimitV1('application/epub+zip','khizana-pdf-bookmark-source64/1'),/pdf_preparation_profile/)
 assert.throws(()=>extractPublicBookBounded({mime:'application/epub+zip',bytes:new Uint8Array(50*1024*1024+1)}),/source_size_bound/)
 assert.throws(()=>extractPublicEpub(zipSync({...files,'OPS/large.xhtml':new Uint8Array(32*1024*1024)})),/epub_archive_bound/)
 assert.throws(()=>extractPublicEpub(zipSync({...files,'../unsafe.jpg':new Uint8Array(1)})),/مسارًا غير آمن/)
 const many={...files}
 for(let i=0;i<10000;i++)many['img/'+i+'.png']=new Uint8Array(0)
 assert.throws(()=>extractPublicEpub(zipSync(many,{level:0})),/epub_archive_bound/)
})
test('EPUB keeps explicit deadlines strict even when CPU accounting is available',async()=>{
 const input={mime:'application/epub+zip',bytes:fixture(3)}
 assert.throws(()=>extractPublicBookBounded(input,{timeoutMs:30001}),/invalid_extraction_timeout/)
 await assert.rejects(extractPublicBookBounded(input,{timeoutMs:1}),/extraction_timeout/)
})
