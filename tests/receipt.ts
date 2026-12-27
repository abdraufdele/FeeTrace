import assert from 'node:assert/strict'
import { receipt } from '../src/sdk.ts'
import record from '../evidence/p4-withdrawal.json' with {type:'json'}
const input={account:record.account,shares:BigInt(record.shares),min:BigInt(record.minimum),ledger:record.simulationLedger}
const confirmed=await receipt(record.hash,input)
assert(confirmed && confirmed.ledger===record.ledger && confirmed.received===input.min)
assert.equal(confirmed.fee,BigInt(record.feeStroops))
await assert.rejects(receipt(record.hash,{...input,shares:input.shares+1n}))
console.log('P4 receipt matched',confirmed.ledger,'and rejected changed shares')
