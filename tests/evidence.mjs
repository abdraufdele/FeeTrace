// Negative-only mutations of fetched RPC responses. No synthetic success path.
import { chromium } from 'playwright'
import { xdr } from '@stellar/stellar-sdk'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(30000)
  let fault = '',
    mutated = false
  await page.route('https://soroban-testnet.stellar.org/**', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    const method = route.request().postDataJSON().method
    if (
      !fault ||
      !['getNetwork', 'getHealth', 'getLedgerEntries', 'simulateTransaction'].includes(method)
    )
      return route.continue()
    const response = await route.fetch()
    const body = await response.json(),
      result = body.result
    if (fault === 'network' && method === 'getNetwork') {
      result.passphrase = 'wrong'
      mutated = true
    }
    if (fault === 'missing' && method === 'getLedgerEntries') {
      result.entries.pop()
      mutated = true
    }
    if (method === 'getLedgerEntries' && result.entries.length === 6) {
      const [first, second] = result.entries
      if (fault === 'code') {
        const entry = result.entries.find(
          (e) => xdr.LedgerKey.fromXdr(e.key, 'base64').type === 'contractCode',
        )
        const val = xdr.LedgerEntryData.fromXdr(entry.xdr, 'base64')
        // Keep the advertised executable hash and tamper only with the returned WASM.
        val.value.code[0] ^= 1
        const changed = val.toXdr('base64')
        assert.notEqual(changed, entry.xdr)
        entry.xdr = changed
        mutated = true
      }
      if (fault === 'spoof') {
        first.xdr = second.xdr
        mutated = true
      }
      if (fault === 'duplicate') {
        first.key = second.key
        mutated = true
      }
      if (fault === 'archived') {
        first.liveUntilLedgerSeq = result.latestLedger
        mutated = true
      }
      if (fault === 'future') {
        first.lastModifiedLedgerSeq = result.latestLedger + 1
        mutated = true
      }
      if (fault === 'mixed') {
        result.latestLedger -= 5
        mutated = true
      }
    }
    if (fault === 'stale' && method === 'getHealth') {
      result.latestLedgerCloseTime = '1'
      mutated = true
    }
    if (fault === 'balance' && method === 'simulateTransaction') {
      delete result.results
      mutated = true
    }
    await route.fulfill({ response, json: body })
  })
  await page.goto(process.env.FEETRACE_UI_ORIGIN ?? 'http://127.0.0.1:4173')
  await page.waitForSelector('.badge.good')
  fault = 'balance'
  await page.click('#simulate')
  await page.waitForSelector('#error:not(:empty)')
  assert(mutated)
  assert(!(await page.isVisible('#sign')))
  for (const item of [
    'network',
    'missing',
    'spoof',
    'duplicate',
    'code',
    'archived',
    'future',
    'mixed',
    'stale',
  ]) {
    fault = item
    mutated = false
    await page.reload()
    await page.waitForFunction(
      () => document.querySelector('#badge').textContent === 'Status unknown',
    )
    assert(mutated, item)
    assert(await page.isDisabled('#simulate'))
    assert.equal(await page.innerText('#rate'), '—')
  }
  console.log(
    'Rejected missing results, wrong network, missing/spoofed/duplicate entries, tampered code, expired TTL, future modification, mixed ledgers and stale health',
  )
} finally {
  await browser.close()
}
