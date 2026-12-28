// One-shot fault injection. Let the real Testnet RPC accept the first transaction,
// then exit before the launcher can poll for a receipt. Never resend on restart.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { rpc } from '@stellar/stellar-sdk'
import input from '../examples/p8.json' with { type: 'json' }
import { plan, checkOperation } from '../scripts/launch-plan.mjs'

const path = 'evidence/launches/testnet-p8-notice.json'
const archive = 'evidence/p8-interruption.json'
assert.deepEqual(process.argv.slice(2), ['--deploy', 'examples/p8.json'])
assert(!fs.existsSync(path) && !fs.existsSync(archive))
const { config, operations } = plan(input)
const send = rpc.Server.prototype.sendTransaction
rpc.Server.prototype.sendTransaction = async function (tx) {
  const journal = JSON.parse(fs.readFileSync(path, 'utf8'))
  assert.deepEqual(journal.config, config)
  const hash = Buffer.from(tx.hash()).toString('hex')
  assert.deepEqual(journal.tx, {
    strategy: { hash, source: config.deployer, status: 'ATTEMPTING' },
  })
  checkOperation(tx, operations.strategy)
  const { status, hash: accepted, latestLedger } = await send.call(this, tx)
  assert.equal(status, 'PENDING')
  assert.equal(accepted, hash)
  fs.writeFileSync(
    archive,
    JSON.stringify({ journal, status, accepted, latestLedger }, null, 2) + '\n',
    { flag: 'wx' },
  )
  console.log('P8 controlled stop after RPC acceptance', accepted, latestLedger)
  process.exit(75)
}
