import {createLexicalProgress} from './lexical-progress-snapshot.mjs'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,statSync,existsSync,openSync,closeSync,unlinkSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {Analyzer,layer1DataFiles} from 'farahidi'
import {createLexicalReadingKeys} from '../packages/search/src/lexical_reading_keys.js'
import {normalizeArabicSearch} from '../packages/search/src/index.ts'
import {resolveExtendedOriginalSpelling as lexicalLookupSpelling,spellingResolutionContract,spellingResolutionIdentity,spellingResolutionProof} from './lexical-extended-original-spelling.mjs'
import {lexicalReadingSourceProof,assertLexicalReadingProofCurrent} from './lexical-reading-source-proof.mjs'

export function lexicalReadingIdentity(){
 const dependency=import.meta.resolve('farahidi'),files=[dependency,new URL('../packages/search/src/lexical_reading_keys.js',import.meta.url),new URL('../packages/search/src/morphology_surface_guard.js',import.meta.url),new URL('../packages/search/src/index.ts',import.meta.url),new URL('../alpha-publish/fts/lexical-lookup-spelling.js',import.meta.url),...layer1DataFiles().map(name=>new URL('./data/'+name,dependency))]
 const hash=createHash('sha256')
 for(const file of files){const bytes=readFileSync(fileURLToPath(file));hash.update(String(bytes.length)+':');hash.update(bytes)}
 return hash.digest('hex')
}
export function buildLexicalReadingGeneration({source,output,sourceIdentity,originalAudit,maxWords=Infinity,batchSize=1000}){
 source=resolve(source);output=resolve(output)
 if(source===output||originalAudit&&resolve(originalAudit)===output||!/^[a-f0-9]{64}$/u.test(sourceIdentity??'')||!Number.isSafeInteger(batchSize)||batchSize<100||batchSize>1000||maxWords!==Infinity&&(!Number.isSafeInteger(maxWords)||maxWords<1))throw Error('reading_generation_arguments')
 const input=new DatabaseSync(source,{readOnly:true}),stats=statSync(source);let db,lock
 try{
  const {original,proof}=lexicalReadingSourceProof({input,source,sourceIdentity,originalAudit})
  const identity={contract:'khizana-lexical-reading-offline-generation/1',sourceIdentity,sourceBytes:stats.size,sourceMtimeMs:stats.mtimeMs,sourceWords:original.words,analysisIdentity:lexicalReadingIdentity(),...proof}
  lock=openSync(output+'.lock','wx');const existing=existsSync(output);db=new DatabaseSync(output)
  db.exec('PRAGMA busy_timeout=5000;PRAGMA journal_mode=DELETE;PRAGMA synchronous=FULL')
  if(!existing)db.exec('CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);CREATE TABLE word_readings(wordId INTEGER PRIMARY KEY,spelling TEXT NOT NULL,surface TEXT NOT NULL,keys TEXT NOT NULL,readings INTEGER NOT NULL);CREATE TABLE reading_keys(kind TEXT NOT NULL,value TEXT NOT NULL,wordId INTEGER NOT NULL,PRIMARY KEY(kind,value,wordId)) WITHOUT ROWID')
  const saved=db.prepare("SELECT value FROM metadata WHERE key='receipt'").get()
  let state=saved?JSON.parse(saved.value):{...identity,lastWordId:0,words:0,rootlessReadingWords:0,unmappedWords:0,analysisComplete:false,rootAnalysisCoverageComplete:false,productionAccepted:false}
  if(Object.entries(identity).some(([key,value])=>state[key]!==value)||state.productionAccepted!==false||!Number.isSafeInteger(state.lastWordId)||state.lastWordId<0||!Number.isSafeInteger(state.words)||state.words<0||state.words>original.words||state.analysisComplete!==(state.words===original.words)||db.prepare('SELECT count(*) n FROM word_readings').get().n!==state.words||input.prepare('SELECT count(*) n FROM words WHERE id<=?').get(state.lastWordId).n!==state.words)throw Error('reading_generation_resume')
  spellingResolutionProof(state)
  // Only unfinished generations adopt the supplemental domain. Legacy completed
  // files remain byte-identical and retain their previous independent proofs.
  if(!state.analysisComplete)state={...state,spellingResolutionContract,spellingResolutionIdentity:spellingResolutionIdentity()}
  const analyze=createLexicalReadingKeys({Analyzer,normalize:normalizeArabicSearch}),insert=db.prepare('INSERT INTO word_readings VALUES(?,?,?,?,?)'),key=db.prepare('INSERT INTO reading_keys VALUES(?,?,?)'),save=db.prepare('INSERT OR REPLACE INTO metadata VALUES(?,?)')
  const progress=createLexicalProgress({path:output+'.generation-progress.json',phase:'generation',totalWords:original.words,sourceIdentity,analysisIdentity:state.analysisIdentity});progress(state.words,state.lastWordId)
  let processed=0
  while(!state.analysisComplete&&processed<maxWords){
   assertLexicalReadingProofCurrent(originalAudit,proof)
   const current=statSync(source);if(current.size!==stats.size||current.mtimeMs!==stats.mtimeMs)throw Error('reading_generation_source_changed')
   const rows=input.prepare('SELECT id,spelling,surface FROM words WHERE id>? ORDER BY id LIMIT ?').all(state.lastWordId,Math.min(batchSize,maxWords-processed))
   if(!rows.length)throw Error('reading_generation_source_count')
   const next={...state};db.exec('BEGIN IMMEDIATE')
   try{
    for(const row of rows){
     const result=analyze(lexicalLookupSpelling(row,normalizeArabicSearch))
     if(result.surface!==row.surface)throw Error('reading_generation_surface')
     insert.run(row.id,row.spelling,row.surface,JSON.stringify(result.keys),result.readings)
     for(const item of result.keys)key.run(item.kind,item.value,row.id)
     if(result.keys.some(item=>item.kind==='literal-stem'))next.rootlessReadingWords++
     if(!result.keys.length)next.unmappedWords++
     next.words++;next.lastWordId=row.id
    }
    next.analysisComplete=next.words===original.words;next.updatedAt=new Date().toISOString();save.run('receipt',JSON.stringify(next));db.exec('COMMIT');state=next;processed+=rows.length;progress(state.words,state.lastWordId)
   }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
  }
  assertLexicalReadingProofCurrent(originalAudit,proof)
  progress(state.words,state.lastWordId,state.analysisComplete?'complete':'paused')
  return {...state,bytes:statSync(output).size}
 }finally{db?.close();input.close();if(lock!==undefined){closeSync(lock);unlinkSync(output+'.lock')}}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){const [source,output,sourceIdentity,max,originalAudit]=process.argv.slice(2);console.log(JSON.stringify(buildLexicalReadingGeneration({source,output,sourceIdentity,originalAudit,maxWords:max===undefined?Infinity:Number(max)})))}
