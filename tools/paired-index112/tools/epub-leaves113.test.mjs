import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync, mkdtempSync, unlinkSync, rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {recoverEpubImages113} from './automatic-pairs113.mjs'
import {openEpub} from '../app/src/epub_import.ts'
const {zipSync,strToU8}=createRequire(new URL('../app/package.json',import.meta.url))('fflate')
const digest=b=>createHash('sha256').update(b).digest('hex')
test('visual recovery respects the actual chapter, same-leaf scan, repeated plates and content anchors',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'kh-test-leaves-'))
 t.after(()=>{
  for(const file of ['fixture.pdf','1.jpg','2.jpg','3.jpg','4.jpg','5.jpg','7.jpg','9.jpg','11.jpg','12.jpg']){
   try{unlinkSync(join(dir,file))}catch(e){if(e.code!=='ENOENT')throw e}
  }
  rmdirSync(dir)
 })
 execFileSync(process.env.KH_PAIR_PYTHON||'python',['-I','-c',[
 'import pymupdf as pdf',
 'doc=pdf.open()',
 'for n in range(1,13):',
 ' p=doc.new_page(width=384,height=512)',
 ' if n in (7,9,11,12):',
 '  p.get_pixmap().save(str(n)+".jpg",jpg_quality=96)',
 '  if n==9:p.insert_text((100,100),"Do not skip")',
 '  continue',
 ' k=2 if n==3 else n',
 ' for r in range(10):',
 '  x=(k*37+r*23)%220+10',
 '  p.draw_rect((x,20+r*46,x+122,40+r*46),color=None,fill=(0,0,0))',
 ' if n<=5:p.get_pixmap().save(str(n)+".jpg",jpg_quality=96)',
 'doc.save("fixture.pdf")'
 ].join('\n')],{cwd:dir,windowsHide:true})
 const pdf=readFileSync(join(dir,'fixture.pdf')),pdfHash=digest(pdf)
 const files={mimetype:strToU8('application/epub+zip'),'META-INF/container.xml':strToU8('<container><rootfile full-path="EPUB/package.opf"/></container>')}
 let manifest='',spine=''
 for(let i=1;i<=12;i++){
  manifest+='<item id="p'+i+'" href="p'+i+'.xhtml" media-type="application/xhtml+xml"/>'
  spine+='<itemref idref="p'+i+'"/>'
  if(i<=5||[7,9,11,12].includes(i))files['EPUB/img/'+i+'.jpg']=readFileSync(join(dir,(i===4?1:i)+'.jpg'))
  const image=i===5?'':i===1?'<a href="s1.xhtml">المصورة</a>':i<=4||[7,9,11,12].includes(i)?'<img src="img/'+i+'.jpg"/>':'<p>المتن الموافق للصفحة '+i+'</p>'
  files['EPUB/p'+i+'.xhtml']=strToU8('<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><header data-scan-index="'+i+'"><span id="start" epub:type="pagebreak" title="'+(i+8)+'">'+(i+8)+'</span></header>'+image+'</body></html>')
 }
 files['EPUB/s1.xhtml']=strToU8('<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><figure><img src="img/1.jpg"/></figure></body></html>')
 files['EPUB/package.opf']=strToU8('<package><metadata><dc:identifier id="uid">urn:sha256:'+pdfHash+'</dc:identifier><dc:source>urn:sha256:'+pdfHash+'</dc:source></metadata><manifest>'+manifest+'</manifest><spine>'+spine+'</spine></package>')
 const epub=zipSync(files),pair={mime:'application/epub+zip',hash:digest(epub),pdfHash,epubProof:true}
 const {parsed}=openEpub(epub,'example.epub','index')
 assert.equal(parsed.scanOrigin113?.pages,12)
 const pages=parsed.chapters.map(c=>c.text)
 const original=pages.map((_,i)=>i<5?null:i+1)
 const map={forward:original.slice(),reverse:original.slice()}
 const load=async(kind,hash)=>{assert.equal(kind,'epub-proof');assert.equal(hash,pair.hash);return epub}
 await recoverEpubImages113(pair,pages,map,pdf,load,()=>120000)
 const expected=original.slice();expected[0]=1
 assert.deepEqual(map.forward,expected)
 assert.deepEqual(map.reverse,expected)
 for(const [record,text] of [[{...pair,pdfHash:'a'.repeat(64)},pages],[pair,pages.toReversed()]]){
  const bad={forward:original.slice(),reverse:original.slice()}
  await recoverEpubImages113(record,text,bad,pdf,load,()=>120000)
  assert.deepEqual(bad.forward,original);assert.deepEqual(bad.reverse,original)
 }
 // Only an isolated white leaf between two corroborated text pages can be restored.
 const holes=pages.map((_,i)=>[7,9,11,12].includes(i+1)?null:i+1)
 const blanks={forward:holes.slice(),reverse:holes.slice()}
 await recoverEpubImages113(pair,pages,blanks,pdf,load,()=>120000)
 holes[6]=7
 assert.deepEqual(blanks.forward,holes)
 assert.deepEqual(blanks.reverse,holes)
 const shifted=original.slice();shifted[6]=8
 await recoverEpubImages113(pair,pages,{forward:shifted,reverse:original.slice()},pdf,()=>assert.fail('shifted edition'),()=>120000)
})

test('short sequential volumes require two strong body anchors and every original plate including the anchors',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'kh-four-'))
 const cleanup=['volume.pdf',...Array.from({length:4},(_,i)=>(i+1)+'.jpg')]
 t.after(()=>{
  for(const file of cleanup)try{unlinkSync(join(dir,file))}catch(e){if(e.code!=='ENOENT')throw e}
  rmdirSync(dir)
 })
 execFileSync(process.env.KH_PAIR_PYTHON||'python',['-I','-c',[
  'import pymupdf as pdf',
  'd=pdf.open()',
  'for i in range(1,5):',
  ' p=d.new_page(width=384,height=512)',
  ' for j in range(8):',
  '  x=12+(i*65+j*34)%212',
  '  p.draw_rect((x,30+j*58,x+130,60+j*58),color=None,fill=(0,0,0))',
  ' p.get_pixmap().save(str(i)+".jpg",jpg_quality=96)',
  'd.save("volume.pdf")'
 ].join('\n')],{cwd:dir,windowsHide:true})
 const pdf=readFileSync(join(dir,'volume.pdf')),pdfHash=digest(pdf)
 const files={mimetype:strToU8('application/epub+zip'),'META-INF/container.xml':strToU8('<container><rootfile full-path="EPUB/package.opf"/></container>')}
 let manifest='',spine=''
 for(let i=1;i<=4;i++){
  manifest+='<item id="p'+i+'" href="p'+i+'.xhtml" media-type="application/xhtml+xml"/>'
  spine+='<itemref idref="p'+i+'"/>'
  files['EPUB/img/'+i+'.jpg']=readFileSync(join(dir,i+'.jpg'))
  files['EPUB/p'+i+'.xhtml']=strToU8('<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><header><span id="start" epub:type="pagebreak" title="'+i+'">'+i+'</span></header><img src="img/'+i+'.jpg"/><p>'+('نص الجزء '+i+' ').repeat(i>2?12:1)+'</p></body></html>')
 }
 files['EPUB/package.opf']=strToU8('<package><metadata><dc:identifier id="uid">urn:sha256:'+pdfHash+'</dc:identifier><dc:source>urn:sha256:'+pdfHash+'</dc:source></metadata><manifest>'+manifest+'</manifest><spine>'+spine+'</spine></package>')
 const run=async (evidence,swap=0,legacy=false)=>{
  const pack=zipSync(swap?{...files,['EPUB/img/'+swap+'.jpg']:files['EPUB/img/1.jpg']}:files)
  const pair={mime:'application/epub+zip',hash:digest(pack),pdfHash,epubProof:true}
  const pages=openEpub(pack,'short.epub','index').parsed.chapters.map((c,i)=>legacy?String(i+1)+' \n'+c.text:c.text)
  if(legacy==='altered')pages[3]+=' other'
  if(legacy==='mixed')pages[2]=openEpub(pack,'short.epub','index').parsed.chapters[2].text
  const map={forward:[null,null,3,4],reverse:[null,null,3,4]}
  await recoverEpubImages113(pair,pages,map,pdf,async()=>pack,()=>120000,new Map(),evidence)
  assert.deepEqual(map.forward,map.reverse)
  return map.forward
 }
 const both=[[3,3,101,84],[4,4,115,95]],unchanged=[null,null,3,4]
 assert.deepEqual(await run(both),[1,2,3,4])
 assert.deepEqual(await run(both,0,true),[1,2,3,4])
 assert.deepEqual(await run(both,0,'altered'),unchanged)
 assert.deepEqual(await run(both,0,'mixed'),unchanged)
 assert.deepEqual(await run(both,2),unchanged)
 assert.deepEqual(await run(both,4),unchanged)
 assert.deepEqual(await run([[3,3,101,84],[3,3,101,84]]),unchanged)
 assert.deepEqual(await run([[3,3,101,84],[4,4,21,12]]),unchanged)
})
