import {parentPort,workerData} from 'node:worker_threads'
import {buildPublicBookLexicalArtifact,verifyPublicBookLexicalArtifact} from './public-book-lexical-artifact.mjs'
try{
 const bytes=Buffer.from(workerData.bytes),original=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
 const options={originalArtifactBytes:bytes},artifact=buildPublicBookLexicalArtifact(original,options),proof=verifyPublicBookLexicalArtifact(original,artifact,options)
 parentPort.postMessage({artifact,proof})
}catch(error){parentPort.postMessage({error:/^[a-z][a-z0-9_]{0,100}$/u.test(error.message)?error.message:'public_lexical_prepare_failed'})}
