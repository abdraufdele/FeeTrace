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
import cli from '../evidence/p4-withdrawal.json' with {type:'json'}
import varial from '../evidence/varial-withdrawal.json' with {type:'json'}
import {
  Address, Contract, Keypair, Networks, StrKey, TransactionBuilder,
  nativeToScVal, scValToNative, xdr,
} from '@stellar/stellar-sdk'

for (const [file, digest] of Object.entries(manifest.sha256)) {
  assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'), digest, file)
}
for (const [record, entry] of [[cli, manifest.withdrawal], [varial, manifest.varialWithdrawal]]) {
  assert(manifest.sha256[entry.receipt])
  assert.deepEqual(JSON.parse(readFileSync(entry.receipt, 'utf8')), record)
  assert.equal(record.network, Networks.TESTNET)
  assert.equal(record.vault, manifest.contracts.vault)
  assert.equal(record.asset, manifest.contracts.asset)
  assert.equal(record.hash, entry.hash)
  assert.equal(record.ledger, entry.ledger)
  assert.equal(record.shares, entry.shareUnits)
  assert.equal(record.feeStroops, entry.feeStroops)
  assert(record.simulationLedger <= record.ledger && Number(record.time) < record.expiry)
  const events = record.events.map(raw => {
    const e = xdr.ContractEvent.fromXdr(raw, 'base64')
    return { id: StrKey.encodeContract(e.contractId.toXdr()),
      topics: e.body.value.topics.map(t => scValToNative(t)), amount: scValToNative(e.body.value.data) }
  })
  assert.equal(events.filter(e => e.id === record.vault && e.topics[0] === 'burn' &&
    e.topics[1] === record.account && e.amount === BigInt(record.shares)).length, 1)
  assert.equal(events.filter(e => e.id === record.asset && e.topics[0] === 'transfer' &&
    e.topics[1] === record.vault && e.topics[2] === record.account &&
    e.amount === BigInt(entry.amountUnits)).length, 1)
}

// The signed Testnet envelope authenticates the account. Wallet attribution
// comes from the observed Chrome session and the user's approval.
assert.equal(manifest.withdrawal.extensionVerified, false)
assert.equal(manifest.varialWithdrawal.extensionVerified, true)
assert.notEqual(cli.account, varial.account)
assert.equal(varial.ledger, 6483927)
assert.equal(varial.status, 'SUCCESS')
assert.equal(varial.shares, '10000000')
assert.equal(varial.minimum, '10000006')
assert.equal(varial.received, '10000006')
assert.equal(varial.feeStroops, '14870')
assert.equal(varial.received, manifest.varialWithdrawal.amountUnits)
assert.equal(varial.simulationLedger, manifest.varialWithdrawal.simulationLedger)
assert.equal(varial.confirmedUTC, new Date(Number(varial.time) * 1000).toISOString())
assert.equal(varial.confirmedUTC, manifest.varialWithdrawal.confirmedUTC)
for (const key of ['trustline', 'provision']) {
  assert.equal(varial[key].hash, manifest.varialWithdrawal[key].hash)
  assert.equal(varial[key].ledger, manifest.varialWithdrawal[key].ledger)
}
const tx = TransactionBuilder.fromXDR(varial.transactionEnvelopeXdr, Networks.TESTNET)
assert.equal(tx.source, varial.account)
assert.equal(Buffer.from(tx.hash()).toString('hex'), varial.hash)
assert.equal(tx.signatures.length, 1)
assert(Keypair.fromPublicKey(tx.source).verify(tx.hash(), tx.signatures[0].signature))
assert.equal(tx.fee, varial.maxFeeStroops)
assert.equal(Number(tx.timeBounds.maxTime), varial.expiry)
const result = xdr.TransactionResult.fromXdr(varial.resultXdr, 'base64')
assert.equal(result.result.type, 'txSuccess')
assert.equal(result.feeCharged, BigInt(varial.feeStroops))
assert.equal(tx.operations.length, 1)
const amount = n => nativeToScVal(BigInt(n), {type:'i128'})
const expected = new Contract(varial.vault).call('withdraw', amount(varial.shares),
  xdr.ScVal.scvVec([amount(varial.minimum)]), new Address(varial.account).toScVal())
const op = tx.toEnvelope().value.tx.operations[0]
assert.equal(op.sourceAccount, null)
assert.equal(op.body.type, 'invokeHostFunction')
assert.equal(op.body.value.hostFunction.toXdr('hex'), expected.body.value.hostFunction.toXdr('hex'))
assert(BigInt(varial.received) >= BigInt(varial.minimum))
console.log('Manifest digests, CLI and Varial movements, Testnet source signature and withdrawal matched')
