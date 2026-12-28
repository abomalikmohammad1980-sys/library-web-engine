// Only the reviewed indexing dependencies belong in an isolated checkout.
// Never overwrite a different live build in an existing working tree.
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
export const helpers=Object.freeze([
 '_public-book-event-outbox.js','_public-book-index-jobs.js',
 '_public-book-search.js','_public-book-pdf-policy.js',
 '_public-book-pdf-preparation-v1.js','_public-book-pdf-text-and-bookmarks-v1.js',
 '_word-bundle.js','_word-digit-fonts.js'
])
const runtime=new URL('./api/',import.meta.url)
const output=new URL('../../alpha-publish/functions/api/',import.meta.url)
const normalize=s=>s.replaceAll('\r\n','\n')
export async function restore({checkOnly=false}={}){
 const pending=[]
 for(const name of helpers){
  const content=await readFile(new URL(name,runtime),'utf8')
  const url=new URL(name,output)
  let current
  try{current=await readFile(url,'utf8')}catch(e){if(checkOnly||e.code!=='ENOENT')throw e}
  if(current===undefined)pending.push({url,content})
  else if(normalize(current)!==normalize(content))throw Error('index_helper_version_mismatch: '+name)
 }
 if(pending.length){
  await mkdir(output,{recursive:true})
  for(const {url,content} of pending)await writeFile(url,content,{flag:'wx'})
 }
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 await restore({checkOnly:process.argv.includes('--check')})
 // Resolve the complete path before requesting a book or acquiring a lease.
 await Promise.all([import('../public-book-index-runner.mjs'),import('../reader-pair-after-index113.mjs'),import('../public-book-index-epub.mjs')])
}
