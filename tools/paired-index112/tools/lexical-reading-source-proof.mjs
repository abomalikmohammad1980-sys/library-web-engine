import {DatabaseSync} from 'node:sqlite'
import {statSync,existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'

// Complete transport is not original-spelling or linguistic acceptance.
export function lexicalReadingSourceProof({input,source,sourceIdentity,originalAudit}){
 const original=JSON.parse(input.prepare("SELECT value FROM metadata WHERE key='receipt'").get()?.value??'null')
 if(original?.sourceIdentity!==sourceIdentity||original.coverageComplete!==true||original.productionAccepted!==false||!Number.isSafeInteger(original.words)||original.words<1||input.prepare('SELECT count(*) n FROM words').get().n!==original.words)throw Error('reading_generation_source')
 if(original.contract==='khizana-heading-lexical-packed-offline-generation/1')return {original,proof:{}}
 if(original.contract!=='khizana-body-lexical-offline-dictionary/1'||typeof originalAudit!=='string'||resolve(originalAudit)===resolve(source)||existsSync(source+'.lock')||existsSync(originalAudit+'.lock'))throw Error('reading_body_original_audit_required')
 const sourceStats=statSync(source),auditStats=statSync(originalAudit),audit=new DatabaseSync(originalAudit,{readOnly:true})
 try{
  const raw=audit.prepare("SELECT value FROM metadata WHERE key='receipt'").get()?.value,receipt=JSON.parse(raw??'null')
  if(receipt?.contract!=='khizana-body-original-spelling-audit/1'||receipt.sourceIdentity!==sourceIdentity||receipt.dictionaryBytes!==sourceStats.size||receipt.dictionaryMtimeMs!==sourceStats.mtimeMs||receipt.sourceBytes!==original.sourceBytes||receipt.sourceMtimeMs!==original.sourceMtimeMs||receipt.sourceRows!==original.sourceRows||receipt.documents!==original.sourceRows||original.documents!==original.sourceRows||receipt.words!==original.words||receipt.originalSpellingsVerified!==true||receipt.productionAccepted!==false||receipt.rootAnalysisCoverageComplete!==false)throw Error('reading_body_original_audit_required')
  const seen=audit.prepare('SELECT count(*) n,min(wordId) first,max(wordId) last FROM seen').get(),words=input.prepare('SELECT min(id) first,max(id) last FROM words').get()
  if(seen.n!==original.words||seen.first!==1||seen.last!==original.words||words.first!==1||words.last!==original.words)throw Error('reading_body_original_audit_words')
  return {original,proof:{sourceContract:original.contract,originalAuditSha256:createHash('sha256').update(raw).digest('hex'),originalAuditBytes:auditStats.size,originalAuditMtimeMs:auditStats.mtimeMs}}
 }finally{audit.close()}
}

export function assertLexicalReadingProofCurrent(originalAudit,proof){
 if(!proof.originalAuditSha256)return
 const current=statSync(originalAudit)
 if(current.size!==proof.originalAuditBytes||current.mtimeMs!==proof.originalAuditMtimeMs||existsSync(originalAudit+'.lock'))throw Error('reading_body_original_audit_changed')
}
