// Negative-only mutations of fetched RPC responses. No synthetic success path.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome',headless:true})
try {
 const page=await browser.newPage()
 page.setDefaultTimeout(30000)
 let fault='',mutated=false
 await page.route('https://soroban-testnet.stellar.org/**',async route=>{
  if(route.request().method()!=='POST')return route.continue()
  const method=route.request().postDataJSON().method
  if(!fault||!['getNetwork','getHealth','getLedgerEntries','simulateTransaction'].includes(method))return route.continue()
  const response=await route.fetch()
  const body=await response.json(), result=body.result
  if(fault==='network'&&method==='getNetwork'){result.passphrase='wrong';mutated=true}
  if(fault==='missing'&&method==='getLedgerEntries'){result.entries.pop();mutated=true}
  if(fault==='spoof'&&method==='getLedgerEntries'){
   result.entries[0].xdr=result.entries[1].xdr;mutated=true
  }
  if(fault==='stale'&&method==='getHealth'){result.latestLedgerCloseTime='1';mutated=true}
  if(fault==='balance'&&method==='simulateTransaction'){delete result.results;mutated=true}
  await route.fulfill({response,json:body})
 })
 await page.goto('http://127.0.0.1:4173')
 await page.waitForSelector('.badge.good')
 fault='balance'
 await page.click('#simulate')
 await page.waitForSelector('#error:not(:empty)')
 assert(mutated);assert(!await page.isVisible('#sign'))
 for(const item of ['network','missing','spoof','stale']){
  fault=item;mutated=false;await page.reload()
  await page.waitForFunction(()=>document.querySelector('#badge').textContent==='Status unknown')
  assert(mutated,item);assert(await page.isDisabled('#simulate'))
  assert.equal(await page.innerText('#rate'),'—')
 }
 console.log('Rejected missing results, network mismatch, missing instances, spoofed instance and stale health')
}finally{await browser.close()}
