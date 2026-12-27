import {ingestionRuntimeConfig,ingestionGateway} from './public-book-index-runner.mjs'
import {runAutomaticPairs113} from './automatic-pairs113.mjs'
import {appendFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

export async function afterIndex113({config,gateway,mode,write,options}){
 if(!config.target||!['check','match'].includes(mode))throw Error('target_required')
 const send=(input,binary)=>gateway({...input,target:config.target},binary)
 if(mode==='check'){
  const state=await send({op:'pair-check'})
  if(typeof state.needed!=='boolean')throw Error('invalid_preflight')
  write('needed='+String(state.needed)+'\n')
  return {needed:state.needed}
 }
 return await runAutomaticPairs113(send,options)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const config=ingestionRuntimeConfig(process.env)
  const report=await afterIndex113({config,gateway:ingestionGateway(config),mode:process.argv[2],write:v=>appendFileSync(process.env.GITHUB_OUTPUT,v)})
  console.log(JSON.stringify(report))
  if(report.retry)process.exitCode=2
 }catch{console.error('reader_pair_pending');process.exitCode=1}
}

