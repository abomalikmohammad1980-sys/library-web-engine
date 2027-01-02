import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
const sha=b=>createHash('sha256').update(b).digest('hex')
const hex=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)
const n=x=>Number.isSafeInteger(x)&&x>0
const expect=(x,why)=>{if(!x)throw Error(why)}
async function runPacker(route,source,withCover){
 const env={}
 for(const k of ['PATH','SystemRoot','WINDIR','PATHEXT','LANG','APPDATA','USERPROFILE'])if(process.env[k])env[k]=process.env[k]
 const child=spawn('python',['-I','-B',join(import.meta.dirname,'pack-stdin.py'),...(withCover?['--with-cover']:[])],
  {cwd:import.meta.dirname,env,shell:false,windowsHide:true,timeout:60000,stdio:['pipe','pipe','pipe']})
 let err=''
 const done=new Promise((resolve,reject)=>{
  child.once('error',reject)
  child.once('close',code=>code===0?resolve():reject(Error('pack_failed '+err.trim())))
 })
 child.stderr.on('data',chunk=>{if(err.length<80)err+=chunk.toString().slice(0,80)})
 child.stdin.on('error',()=>{})
 child.stdin.write(JSON.stringify(route)+'\n')
 child.stdin.end(source)
 const bytes=[]
 let size=0
 const read=(async()=>{for await(const b of child.stdout){size+=b.length;if(size>9437184+8388608+8){child.kill();throw Error('output_bound')}bytes.push(b)}})()
 await Promise.all([done,read])
 const raw=Buffer.concat(bytes,size)
 const msize=raw.readUInt32BE(0)
 expect(msize>0&&msize<=8388608&&msize+8<size,'manifest_bound')
 const manifest=raw.subarray(4,4+msize),packSize=raw.readUInt32BE(4+msize),pages=raw.subarray(8+msize)
 const m=JSON.parse(manifest)
 expect(packSize<=9437184&&packSize===pages.length&&packSize===m.packBytes&&sha(pages)===m.packSha256&&m.contract==='khizana-epub-pages/1'&&
   m.bookId===route.bookId && m.publicationVersion===route.publicationVersion && m.sourceSha256===route.sourceSha256&&
   m.totalPages===route.chapters && m.pages.length===route.chapters,'pack_contract')
 return {manifest,pages}
}

export async function buildEpubWindow129(route,bytes){
 expect(route.sourceFormat==='epub' && n(route.publicationVersion) && hex(route.sourceSha256)
    && n(route.chapters)&&route.chapters<=20000&&bytes instanceof Uint8Array&&bytes.length<=52428800&&
    sha(bytes)===route.sourceSha256,'epub_source_guard')
 return runPacker(route,bytes,true)
}

