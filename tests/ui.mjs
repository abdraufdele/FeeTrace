import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import proof from '../evidence/testnet.json' with { type: 'json' }
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 940 } })
  page.setDefaultTimeout(20000)
  page.on('pageerror', (e) => console.log(e.message.slice(0, 160)))
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 180))
  })
  const click = (s) => page.locator(s).click()
  const wait = (s) => page.waitForSelector(s)
  await page.goto(process.env.FEETRACE_UI_ORIGIN ?? 'http://127.0.0.1:4173/')
  await page.waitForTimeout(5500)
  await page.screenshot({ path: '.build/desktop.png', fullPage: true })
  console.log((await page.locator('body').innerText()).slice(0, 350))
  await wait('.badge.good')
  assert.match(await page.innerText('#timeline'), /27 Dec 2026 · Confirmed Testnet history/)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await click('#verifyReceipt')
  await page.waitForFunction(() =>
    document.querySelector('#checked').textContent.includes('matched ledger'),
  )
  await click('#simulate')
  await page.waitForFunction(
    () =>
      document.querySelector('#quoteInfo').textContent || document.querySelector('#error').textContent,
  )
  console.log(await page.locator('#output').innerText(), await page.locator('#error').innerText())
  assert.match(await page.locator('#output').innerText(), /^\d/)
  assert(!(await page.isVisible('#sign')))
  await page.locator('input').fill('0.00000001')
  assert.equal(await page.locator('#output').innerText(), '— FTUSD')
  await click('#simulate')
  await wait('#error:not(:empty)')
  await page.locator('input').fill('10')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: '.build/mobile.png', fullPage: true })
  for (const id of ['proof', 'developers', 'passport']) {
    await click('nav a[href="#' + id + '"]')
    assert(await page.isVisible('#' + id))
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await click('#connect')
  await wait('#alert:not([hidden])')
  await click('#network')
  assert(!(await page.isVisible('#exit')))
  assert(!(await page.isVisible('#connect')))
  await page.waitForFunction(() => document.querySelector('#badge').textContent === 'No verified policy')
  console.log('Mainnet', await page.locator('#rate').innerText())
  await page.route('https://soroban-testnet.stellar.org/**', (route) => route.abort())
  await click('#network')
  await page.waitForFunction(() => document.querySelector('#badge').textContent === 'Status unknown')
  assert(await page.isDisabled('#simulate'))
  await click('nav a[href="#proof"]')
  const history = await page.innerText('#proof')
  assert.match(history, /27 Dec 2026 · Stellar Testnet · Controlled synthetic yield/)
  assert.match(history, /Failed simulations\s+No transactions submitted/)
  const base = 'https://stellar.expert/explorer/testnet/'
  const steps = ['controlChange', 'deposit', 'invest', 'schedule', 'noticeDeposit', 'noticeExit',
    'harvest', 'execute', 'distribute', 'postExit']
  for (const step of steps) {
    const { hash, ledger } = proof.tx[step]
    assert.equal((await page.locator('#proof a[href="' + base + 'tx/' + hash + '"]').innerText()).trim(), '#' + ledger)
  }
  for (const id of Object.values(proof.ids)) {
    assert.equal(await page.locator('#proof a[href="' + base + 'contract/' + id + '"]').count(), 1)
  }
  assert(!(await page.isVisible('#sign')))
  console.log('Dated proof matched 10 transactions and 5 contracts with Testnet RPC blocked')
  console.log('UI checks passed')
} finally {
  await browser.close()
}
