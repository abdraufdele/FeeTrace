// Isolated Chrome transport for the disposable P2 Stellar CLI wallet.
// Only the wallet module is routed. The application, RPC and contracts are real.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { Networks, TransactionBuilder, Keypair, Contract, Address, rpc, scValToNative, nativeToScVal, xdr } from '@stellar/stellar-sdk'
import d from '../evidence/testnet.json' with {type:'json'}

const submit = process.argv.includes('--submit')
const origin = 'http://127.0.0.1:4173'
const record = 'evidence/p4-withdrawal.json'
const network = Networks.TESTNET
const url = 'https://soroban-testnet.stellar.org'
const server = new rpc.Server(url)
const saver = d.keys.saver
const alias = 'ft-d36dff4f5670-saver'
const cli = (args,input) => {
  const win=process.platform==='win32'
  const r=spawnSync(win?'wsl.exe':'stellar',[...(win?['-e','./.build/stellar']:[]),'--quiet',...args],
    {input,encoding:'utf8',timeout:15000})
  assert.equal(r.status,0,'CLI wallet unavailable')
  return r.stdout.trim()
}
if(submit) assert(!existsSync(record),'Do not replay the recorded withdrawal')
assert.equal(cli(['keys','address',alias]),saver)
assert.equal((await server.getNetwork()).passphrase,network)
const browser=await chromium.launch({channel:'chrome',headless:true})
const page=await browser.newPage({viewport:{width:390,height:844}})
page.setDefaultTimeout(50000)
let mode='wrong-network', attempts=0, signed=0, sends=0, journal, err
const amount=n=>nativeToScVal(n,{type:'i128'})
const shares=10000000n
try{
 await page.exposeBinding('walletRequest',async ({frame},type,payload)=>{
  try {
  assert.equal(frame,page.mainFrame())
  assert.equal(new URL(frame.url()).origin,origin)
  if(type==='network')return {networkPassphrase:mode==='wrong-network'?Networks.PUBLIC:network}
  if(type==='address')return {address:saver}
  assert.equal(type,'sign')
  attempts++
  if(mode==='deny')return {error:{message:'User declined'}}
  assert(submit&&mode==='approve'&&signed===0)
  const [wire,opt]=payload
  assert.equal(opt.address,saver);assert.equal(opt.networkPassphrase,network)
  const tx=TransactionBuilder.fromXDR(wire,network)
  assert.equal(tx.source,saver);assert.equal(tx.operations.length,1);assert.equal(tx.signatures.length,0)
  assert(BigInt(tx.fee)>0n&&BigInt(tx.fee)<=100000n)
  const expiry=Number(tx.timeBounds.maxTime)
  assert(expiry>Date.now()/1000+5&&expiry<Date.now()/1000+65)
  const operation=tx.toEnvelope().value.tx.operations[0]
  assert.equal(operation.sourceAccount,null)
  const fn=operation.body.value.hostFunction
  const units=scValToNative(fn.value.args[1])[0]
  assert(units>=shares&&units<shares+1000n)
  const expected=new Contract(d.ids.vault).call('withdraw',amount(shares),xdr.ScVal.scvVec([amount(units)]),new Address(saver).toScVal())
  assert.equal(fn.toXdr('hex'),expected.body.value.hostFunction.toXdr('hex'))
  const auth=operation.body.value.auth
  assert.equal(auth.length,1);assert.equal(auth[0].credentials.type,'sorobanCredentialsSourceAccount')
  assert.equal(auth[0].rootInvocation.function.value.toXdr('hex'),fn.value.toXdr('hex'))
  assert.equal(auth[0].rootInvocation.subInvocations.length,0)
  const sim=await server.simulateTransaction(tx,undefined,'enforce')
  assert(!sim.error&&sim.result)
  assert.equal(sim.result.retval.toXdr('hex'),fn.value.args[1].toXdr('hex'))
  const signedTxXdr=cli(['tx','sign','--sign-with-key',alias,'--rpc-url',url,'--network-passphrase',network],wire)
  const envelope=TransactionBuilder.fromXDR(signedTxXdr,network)
  assert.deepEqual(tx.hash(),envelope.hash())
  assert(Keypair.fromPublicKey(saver).verify(tx.hash(),envelope.signatures[0].signature))
  signed++
  journal={network,signer:'Stellar CLI via isolated Playwright wallet adapter',account:saver,
   vault:d.ids.vault,asset:d.ids.asset,shares:String(shares),minimum:String(units),expiry,
   simulationLedger:sim.latestLedger,hash:Buffer.from(tx.hash()).toString('hex')}
  console.log('Signed',journal.hash)
  return {signedTxXdr,signerAddress:saver}
  } catch(e) {console.error('Wallet rejected request',e.stack.split('\n').slice(0,5));throw e}
 })
 // Only the test page can reach this adapter. Never add it to production.
 let walletLoads=0
 await page.route(origin+'/assets/index.min-*.js',route=>{
  walletLoads++
  return route.fulfill({contentType:'application/javascript',body:
  'export default { isConnected:async()=>({isConnected:true}),getAddress:()=>walletRequest("address"),requestAccess:()=>walletRequest("address"),getNetworkDetails:()=>walletRequest("network"),signTransaction:(...args)=>walletRequest("sign",args) }'})
 })
 page.on('request',req=>{
  if(req.method()==='POST'&&req.postDataJSON()?.method==='sendTransaction')sends++
 })
 page.on('pageerror',e=>{err=e.message})
 const click=id=>page.locator('#'+id).click()
 const wait=sel=>page.waitForSelector(sel)
 await page.goto(origin)
 await wait('.badge.good')
 assert.equal(walletLoads,0,'Signed-out passport loaded the wallet SDK')
 await click('connect'); await wait('#alert:not([hidden])')
 assert.equal(walletLoads,1,'Connect should load the wallet SDK once')
 assert.equal(attempts,0);console.log('Wrong wallet network rejected')
 mode='deny';await click('connect')
 await page.waitForFunction(()=>document.querySelector('#owner').textContent==='Connected wallet')
 async function quote(){
  await page.fill('#amount','1');await click('simulate')
  await page.waitForFunction(()=>!document.querySelector('#sign').hidden||document.querySelector('#error').textContent)
  assert(await page.isVisible('#sign'),await page.innerText('#error'))
 }
 await quote();await page.fill('#amount','2');assert(!await page.isVisible('#sign'))
 console.log('Changed shares invalidated preview')
 await quote();await click('sign')
 await page.waitForFunction(()=>document.querySelector('#error').textContent.includes('No confirmed'))
 assert.equal(attempts,1);assert.equal(sends,0)
 console.log('Signature declined, no send')
 if(submit){
  mode='approve';await quote()
  const intent=await page.innerText('#quoteInfo')
  await click('sign')
  await page.waitForFunction(()=>document.querySelector('#confirmed').textContent.includes('Confirmed withdrawal')||document.querySelector('#error').textContent.includes('No confirmed'),null,{timeout:90000})
  assert.equal(signed,1);assert.equal(sends,1)
  const receipt=await page.innerText('#confirmed')
  assert(receipt.includes('Confirmed withdrawal'),receipt)
  const t=await server.getTransaction(journal.hash)
  assert.equal(t.status,'SUCCESS');assert(t.ledger>=journal.simulationLedger&&Number(t.createdAt)<=journal.expiry)
  assert.equal(t.returnValue.toXdr('hex'),xdr.ScVal.scvVec([amount(BigInt(journal.minimum))]).toXdr('hex'))
  Object.assign(journal,{preview:intent,receipt,ledger:t.ledger,time:t.createdAt,feeStroops:String(t.resultXdr.feeCharged),
    events:t.events.contractEventsXdr.flat().map(e=>e.toXdr('base64'))})
  writeFileSync(record,JSON.stringify(journal,null,2)+'\n',{flag:'wx'})
  console.log(journal.ledger,receipt)
 }
 assert(!err,err)
}finally{await browser.close()}
