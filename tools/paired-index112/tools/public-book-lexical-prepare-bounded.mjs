import {Worker} from 'node:worker_threads'
// Local/dedicated-runner preparation only; no publication or cloud writes.
export function preparePublicBookLexicalBounded(bytes,{timeoutMs=120000}={}){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength<1||bytes.byteLength>16000000)throw Error('public_lexical_source_budget')
 if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>120000)throw Error('public_lexical_prepare_timeout_bound')
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./public-book-lexical-prepare-worker.mjs',import.meta.url),{workerData:{bytes},execArgv:[],env:{},resourceLimits:{maxOldGenerationSizeMb:256,maxYoungGenerationSizeMb:32}})
  let done=false
  const finish=(error,result)=>{if(done)return;done=true;clearTimeout(timer);void worker.terminate();error?reject(error):resolve(result)}
  const timer=setTimeout(()=>finish(Error('public_lexical_prepare_timeout')),timeoutMs)
  worker.once('message',message=>{
   if(message?.error)return finish(Error(message.error))
   const {artifact,proof}=message??{}
   if(artifact?.runtimeAccepted!==false||artifact?.productionAccepted!==false||proof?.runtimeAccepted!==false||proof?.productionAccepted!==false||proof?.originalSerialization!=='verified-source-bytes'||proof?.allOriginalAnalysesRecomputed!==true||proof?.allOriginalCoordinatesCompared!==true)return finish(Error('public_lexical_prepare_proof'))
   finish(null,{artifact,proof})
  })
  worker.once('error',()=>finish(Error('public_lexical_prepare_worker_failed')))
  worker.once('exit',()=>{if(!done)finish(Error('public_lexical_prepare_worker_failed'))})
 })
}
