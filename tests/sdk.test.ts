import test from 'node:test'
import assert from 'node:assert/strict'
import { units, format, percent, vault, verify, sameIntent, passport, mainVault } from '../src/sdk.ts'
import proof from '../evidence/testnet.json' with { type: 'json' }
const s = { time: Math.floor(Date.now() / 1000), ledger: 100 }
test('exact units', () => {
  for (const a of ['1', '0.0000001', '998877665544332211.000001']) assert.equal(format(units(a)), a)
  for (const a of ['0', '-1', '1e7', '1.11111111', '9'.repeat(32)]) assert.throws(() => units(a))
  assert.equal(percent(1800), '18%')
})
test('reject changed deployment evidence and stale ledger', () => {
  const { vault: v, policy: c, strategy: t } = proof.boundState
  const valid = () => verify('testnet', vault, s, v, c, t)
  Object.assign(c.data.policy, { delay: 180n, last_id: 1n })
  assert.equal(valid().status, 'verified')
  for (const [obj, key, value] of [
    [c, 'hash', ''],
    [v.data, 'Manager', ''],
    [v.data, 'Upgradable', true],
    [c.data.policy, 'bound', false],
    [c.data.policy, 'rate', NaN],
    [c.data.policy, 'pending', ['Change']],
    [s, 'time', 1],
    [t.data, 'Apr', 0],
  ]) {
    const old = obj[key]
    obj[key] = value
    assert.throws(valid)
    obj[key] = old
  }
  const q = { scheduled: BigInt(s.time), new: 0, old: 1800, id: 1n, earliest: BigInt(s.time + 180) }
  c.data.policy.pending = ['Change', q]
  assert.equal(valid().pending.new, 0)
  q.earliest--
  assert.throws(valid)
})
test('unsupported identities fail closed', async () => {
  assert.equal((await passport('mainnet', vault)).status, 'unknown')
  assert.equal((await passport('testnet', mainVault)).status, 'unknown')
})
test('intent invalidation', () => {
  const q = {
    ...s,
    expiry: s.time + 20,
    account: 'A',
    network: 'testnet',
    vault,
    policy: 'A',
    shares: 1n,
    min: 1n,
    balance: 2n,
    asset: 'X',
    sequence: '1',
    liquid: 1n,
  }
  sameIntent(q, q)
  for (const k of Object.keys(q)) assert.throws(() => sameIntent(q, { ...q, [k]: 0 }))
})

test('untrusted state cannot confer a badge', () => {
  const {vault:v,policy:c,strategy:t} = structuredClone(proof.preBind)
  const stamp = {ledger:100,time:Math.floor(Date.now()/1000)}
  Object.assign(c.data.policy,{bound:true,delay:180n,last_id:0n})
  const verifyNow=()=>verify('testnet',vault,stamp,v,c,t)
  assert.equal(verifyNow().status,'verified')
  for (const [obj,key,bad] of [
    [c.data.policy,'vault',mainVault], [c.data.policy,'operator',v.data.Manager],
    [c.data.policy,'pending',['Empty','extra']], [c.data.policy,'delay',179n],
    [c.data.policy,'cap',2001], [v,'hash',c.hash], [t,'hash',v.hash],
    [v.data,'DeFindexProtocolFeeRate',undefined], [v.data,'VaultFeeReceiver',proof.keys.saver],
    [v.data,'EmergencyManager',v.data.RebalanceManager], [v.data,'Upgradable',undefined],
    [v.data,'AssetStrategySet,0',null], [stamp,'ledger',0], [stamp,'time',stamp.time+90]
  ]){
    const old=obj[key];obj[key]=bad
    assert.throws(verifyNow,key)
    obj[key]=old
  }
  assert.throws(()=>verify('testnet',vault,stamp,v,undefined,t))
})
test('30-second expiry, missing values and mismatched inputs stop before signing',async()=>{
  const {fresh,withdraw,preview}=await import('../src/sdk.ts')
  const now=Math.floor(Date.now()/1000)
  const valid={time:now,ledger:100}
  assert(fresh(valid,now+29));assert(!fresh(valid,now+30))
  const request={network:'testnet',vault,account:proof.keys.saver,shares:units('1')}
  const q={...valid,...request,expiry:now+50,maxFee:50000n}
  const forbidden=()=>assert.fail('signing or sending was attempted')
  for(const [data,address,current] of [[{...q,time:now-31},q.account,true],
      [{...q,expiry:now},q.account,true],[q,proof.keys.operator,true],[q,q.account,false]]){
    await assert.rejects(withdraw(data,{account:async()=>address,sign:forbidden},()=>current,forbidden),/preview changed/)
  }
  for(const invalid of [{network:'mainnet'},{vault:mainVault},{account:''},{shares:0n},{shares:1n<<127n}]){
    await assert.rejects(preview({...request,...invalid}))
  }
  assert.throws(()=>sameIntent(q,{...q,ledger:99}))
  assert.throws(()=>sameIntent(q,{...q,maxFee:undefined}))
})
