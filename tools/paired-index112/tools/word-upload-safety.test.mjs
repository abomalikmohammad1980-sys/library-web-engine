import test from 'node:test'
import assert from 'node:assert/strict'
import {zipSync,strToU8} from 'fflate'
import {safeWordUpload} from '../deployment/cloudflare/functions/api/_word-upload-safety.js'
const document=(text='text',rel='',level=0)=>new File([zipSync({'[Content_Types].xml':strToU8('<Types/>'),'word/document.xml':strToU8('<document>'+text+'</document>'),...(rel?{'word/_rels/document.xml.rels':strToU8('<Relationships>'+rel+'</Relationships>')}:{})},{level})],'fixture.docx')
const relation=(target,type='hyperlink')=>`<Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" TargetMode="External" Target="${target}"/>`
test('navigation mail links are permitted; external active resources remain rejected',async()=>{
 for(const target of ['https://example.test/','mailto:reader@example.test'])assert.equal(await safeWordUpload(document('text',relation(target))),true)
 for(const target of ['file:///c:/x','javascript:alert(1)','https://user:pass@example.test/'])assert.equal(await safeWordUpload(document('text',relation(target))),false)
 assert.equal(await safeWordUpload(document('text',relation('https://example.test/image','image'))),false)
})
test('large body XML is accepted without removing active XML rejection',async()=>{
 // The body may exceed 20 MiB after decompression. A stored 23 MiB file
 // exceeds the upload limit. Exercise both bounds without weakening the gate.
 const size=23*1024*1024
 const stored=document(' '.repeat(size))
 assert(stored.size>20*1024*1024)
 assert.equal(await safeWordUpload(stored),false)
 const text=Array.from({length:Math.ceil(size/256)},(_,i)=>String(i).padStart(6,'0')+' '.repeat(250)).join('').slice(0,size)
 const packed=document(text,'',1)
 assert(packed.size<20*1024*1024&&packed.size*200>size)
 assert.equal(await safeWordUpload(packed),true)
 for(const text of ['<!DOCTYPE x>','&#68;&#68;&#69;AUTO',' '.repeat(65523)+'&#68;&#68;&#69;AUTO'])assert.equal(await safeWordUpload(document(text)),false)
 assert.equal(await safeWordUpload(new File(['bad'],'fixture.docx')),false)
})

test('hex paragraph IDs at stream carry boundaries remain valid; DDE fields remain rejected',async()=>{
 const xml='<document>'+ ' '.repeat(63467)+'<p id="ABC0DDE"/> '+' '.repeat(3000)+'</document>'
 const plain=new File([zipSync({'[Content_Types].xml':strToU8('<Types/>'),'word/document.xml':strToU8(xml)},{level:0})],'fixture.docx')
 assert.equal(await safeWordUpload(plain),true)
 for(const text of ['<instrText>DDE "cmd"</instrText>','<fldSimple instr="DDE app topic"/>','<instrText>&#68;&#68;&#69; app</instrText>'])assert.equal(await safeWordUpload(document(text)),false)
})

