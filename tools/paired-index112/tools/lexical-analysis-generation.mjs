import {createLexicalProgress} from './lexical-progress-snapshot.mjs'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,statSync,existsSync,openSync,closeSync,unlinkSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {Analyzer,layer1DataFiles} from 'farahidi'
import {createLexicalSpellingAnalysis} from '../packages/search/src/lexical_spelling_analysis.js'
import {normalizeArabicSearch} from '../packages/search/src/index.ts'
import {resolveExtendedOriginalSpelling as lexicalLookupSpelling,spellingResolutionContract,spellingResolutionIdentity,spellingResolutionProof} from './lexical-extended-original-spelling.mjs'
import {lexicalReadingSourceProof,assertLexicalReadingProofCurrent} from './lexical-reading-source-proof.mjs'

export function lexicalAnalysisIdentity(){
 const dependency=import.meta.resolve('farahidi'),files=[dependency,new URL('../packages/search/src/lexical_spelling_analysis.js',import.meta.url),new URL('../packages/search/src/morphology_surface_guard.js',import.meta.url),new URL('../packages/search/src/index.ts',import.meta.url),new URL('../alpha-publish/fts/lexical-lookup-spelling.js',import.meta.url),...layer1DataFiles().map(name=>new URL('./data/'+name,dependency))]
 const hash=createHash('sha256')
 for(const file of files){const bytes=readFileSync(fileURLToPath(file));hash.update(String(bytes.length)+':');hash.update(bytes)}
 return hash.digest('hex')
}
export function buildLexicalAnalysisGeneration({source,output,sourceIdentity,originalAudit,maxWords=Infinity,batchSize=1000}){
 source=resolve(source);output=resolve(output)
 if(source===output||originalAudit&&resolve(originalAudit)===output||! /^[a-f0-9]{64}$/.test(sourceIdentity??'')||!Number.isSafeInteger(batchSize)||batchSize<100||batchSize>1000||maxWords!==Infinity&&(!Number.isSafeInteger(maxWords)||maxWords<1))throw Error('analysis_generation_arguments')
 const input=new DatabaseSync(source,{readOnly:true}),stats=statSync(source);let db,lock
 try{
  const {original,proof}=lexicalReadingSourceProof({input,source,sourceIdentity,originalAudit})
  const identity={contract:'khizana-lexical-analysis-offline-generation/2',sourceIdentity,sourceBytes:stats.size,sourceMtimeMs:stats.mtimeMs,sourceWords:original.words,analysisIdentity:lexicalAnalysisIdentity(),...proof}
  lock=openSync(output+'.lock','wx');const existing=existsSync(output);db=new DatabaseSync(output)
  db.exec('PRAGMA busy_timeout=5000;PRAGMA journal_mode=DELETE;PRAGMA synchronous=FULL')
  if(!existing)db.exec('CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);CREATE TABLE analyses(wordId INTEGER PRIMARY KEY,spelling TEXT NOT NULL,surface TEXT NOT NULL,roots TEXT NOT NULL,stems TEXT NOT NULL,status TEXT NOT NULL);CREATE TABLE lexical_keys(mode TEXT NOT NULL,value TEXT NOT NULL,wordId INTEGER NOT NULL,PRIMARY KEY(mode,value,wordId)) WITHOUT ROWID')
  const saved=db.prepare("SELECT value FROM metadata WHERE key='receipt'").get()
  let state=saved?JSON.parse(saved.value):{...identity,lastWordId:0,words:0,recoveredRootWords:0,unanalysedArabicWords:0,literalNonArabicWords:0,analysisComplete:false,rootAnalysisCoverageComplete:false,productionAccepted:false}
  if(Object.entries(identity).some(([key,value])=>state[key]!==value)||state.productionAccepted!==false||db.prepare('SELECT count(*) n FROM analyses').get().n!==state.words||input.prepare('SELECT count(*) n FROM words WHERE id<=?').get(state.lastWordId).n!==state.words)throw Error('analysis_generation_resume')
  spellingResolutionProof(state)
  // Only unfinished generations adopt the supplemental domain. Legacy completed
  // files remain byte-identical and retain their previous independent proofs.
  if(!state.analysisComplete)state={...state,spellingResolutionContract,spellingResolutionIdentity:spellingResolutionIdentity()}
  const analyze=createLexicalSpellingAnalysis({Analyzer,normalize:normalizeArabicSearch}),insert=db.prepare('INSERT INTO analyses VALUES(?,?,?,?,?,?)'),key=db.prepare('INSERT INTO lexical_keys VALUES(?,?,?)'),save=db.prepare('INSERT OR REPLACE INTO metadata VALUES(?,?)')
  const progress=createLexicalProgress({path:output+'.generation-progress.json',phase:'generation',totalWords:original.words,sourceIdentity,analysisIdentity:state.analysisIdentity});progress(state.words,state.lastWordId)
  let processed=0
  while(!state.analysisComplete&&processed<maxWords){
   assertLexicalReadingProofCurrent(originalAudit,proof)
   const current=statSync(source);if(current.size!==stats.size||current.mtimeMs!==stats.mtimeMs)throw Error('analysis_generation_source_changed')
   const rows=input.prepare('SELECT id,spelling,surface,roots FROM words WHERE id>? ORDER BY id LIMIT ?').all(state.lastWordId,Math.min(batchSize,maxWords-processed))
   if(!rows.length)throw Error('analysis_generation_source_count')
   const next={...state};db.exec('BEGIN IMMEDIATE')
   try{
    for(const row of rows){
     const spelling=lexicalLookupSpelling(row,normalizeArabicSearch),result=analyze(spelling)
     if(result.surface!==row.surface)throw Error('analysis_generation_surface')
     insert.run(row.id,row.spelling,row.surface,JSON.stringify(result.roots),JSON.stringify(result.stems),result.status)
     for(const value of result.roots)key.run('root',value,row.id)
     for(const value of result.stems)key.run('morphological',value,row.id)
     if(result.roots.length&&!JSON.parse(row.roots).length)next.recoveredRootWords++
     if(result.status==='unanalysed-arabic')next.unanalysedArabicWords++
     if(result.status==='literal-non-arabic')next.literalNonArabicWords++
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
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){const [source,output,sourceIdentity,max,originalAudit]=process.argv.slice(2);console.log(JSON.stringify(buildLexicalAnalysisGeneration({source,output,sourceIdentity,originalAudit,maxWords:max===undefined?Infinity:Number(max)})))}
