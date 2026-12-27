import {writeFileSync,renameSync,unlinkSync} from 'node:fs'
export function createLexicalProgress({path,phase,totalWords,sourceIdentity,analysisIdentity,clock=Date.now}){
 const started=clock(),startedAt=new Date(started).toISOString();let previous=0,initialWords,lastWords=0,failed=false
 return (words,lastWordId,status='running')=>{
  if(!Number.isSafeInteger(words)||words<0||words>totalWords||words<lastWords||!Number.isSafeInteger(lastWordId)||lastWordId<0)throw Error('lexical_progress_count')
  if(initialWords===undefined)initialWords=words
  lastWords=words;const now=clock();if(status==='running'&&previous&&now-previous<30000)return
  previous=now;const seconds=(now-started)/1000,processed=words-initialWords,rate=seconds>0?processed/seconds:0
  const value={contract:'khizana-lexical-local-progress/1',pid:process.pid,phase,startedAt,updatedAt:new Date(now).toISOString(),sourceIdentity,analysisIdentity,totalWords,words,lastWordId,status,countersMeaning:phase==='generation'?'committed-generated-rows':'independently-recomputed-rows',productionAccepted:false,cloudWrites:0,accepted:false,processedThisRun:processed,elapsedSeconds:seconds,wordsPerSecond:rate,estimatedRemainingSeconds:rate>0?Math.round((totalWords-words)/rate):null}
  const temp=path+'.tmp-'+process.pid
  try{writeFileSync(temp,JSON.stringify(value,null,2)+'\n');renameSync(temp,path)}catch(error){try{unlinkSync(temp)}catch{}if(!failed){failed=true;process.stderr.write('lexical_progress_write_failed:'+error.code+'\n')}}
 }
}
