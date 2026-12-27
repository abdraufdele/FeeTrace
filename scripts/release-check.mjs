import {execFileSync} from 'node:child_process'
import {readFileSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:16000000})
const files=git('ls-files','--cached','--others','--exclude-standard','-z').split('\0').filter(Boolean)
const inspect=(name,s)=>{
 // Never echo matches or key contents.
 const secrets=/\bS[A-Z2-7]{55}\b|-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|\b(?:ghp_|github_pat_|sk-proj-|AKIA)[a-zA-Z0-9_]{16,}|(?:seed_phrase|secret_key)\s*=\s*["'][^"']+["']/
 assert(!secrets.test(s),'Potential credential in '+name)
}
for(const file of files){
 assert(!/(^|\/)(\.env|\.stellar|\.upstream|stellar-contracts-|node_modules)|\.(wasm|zip|tar|gz|tgz|pem|key|exe)$/i.test(file),'Exclude '+file)
 inspect(file,readFileSync(file,'utf8'))
}
for(const name of readdirSync('dist',{recursive:true,withFileTypes:true})){
 if(name.isDirectory())continue
 assert(!/\.(map|wasm|gz|zip|tgz|env)$/.test(name.name))
 const s=readFileSync(name.parentPath+'/'+name.name,'utf8')
 inspect(name.name,s)
 assert(!/walletRequest|--sign-with-key|ft-d36dff4f5670-saver/.test(s))
}
const commits=git('rev-list','--all').trim().split('\n').filter(Boolean)
for(const commit of commits)inspect('commit '+commit,git('show','--format=fuller','--no-ext-diff',commit))
console.log('Pattern scan passed:',files.length,'source files, dist,',commits.length,'commits')

import { createHash } from 'node:crypto'
import manifest from '../evidence/manifest.json' with {type:'json'}
import record from '../evidence/p4-withdrawal.json' with {type:'json'}
import { Networks, StrKey, xdr, scValToNative } from '@stellar/stellar-sdk'
for (const [file, digest] of Object.entries(manifest.sha256)) {
  assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'), digest, file)
}
assert.equal(record.network, Networks.TESTNET)
assert.equal(record.hash, manifest.withdrawal.hash)
assert.equal(record.ledger, manifest.withdrawal.ledger)
assert(record.simulationLedger <= record.ledger && Number(record.time) < record.expiry)
const events = record.events.map(raw => {
  const e = xdr.ContractEvent.fromXdr(raw, 'base64')
  return { id: StrKey.encodeContract(e.contractId.toXdr()),
    topics: e.body.value.topics.map(t => scValToNative(t)), amount: scValToNative(e.body.value.data) }
})
assert.equal(events.filter(e => e.id === manifest.contracts.vault && e.topics[0] === 'burn' &&
  e.topics[1] === record.account && e.amount === BigInt(record.shares)).length, 1)
assert.equal(events.filter(e => e.id === manifest.contracts.asset && e.topics[0] === 'transfer' &&
  e.topics[1] === manifest.contracts.vault && e.topics[2] === record.account &&
  e.amount === BigInt(manifest.withdrawal.amountUnits)).length, 1)
console.log('Manifest digests and archived P4 burn/transfer matched')
