// Production UI checks. All successful passports come directly from Testnet.
// Only the negative tests block, delay or age a real response.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import p5 from '../evidence/testnet.json' with { type: 'json' }
import p6 from '../evidence/launch-verify.json' with { type: 'json' }
import p8 from '../evidence/p8.json' with { type: 'json' }
const origin = process.env.FEETRACE_UI_ORIGIN ?? 'http://127.0.0.1:4173'
mkdirSync('.build', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 940 } })
  page.setDefaultTimeout(25000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const requests = []
  let fault = '',
    hold,
    delayed,
    release
  const rpc = 'https://soroban-testnet.stellar.org/**'
  await page.route(rpc, async (route) => {
    const req = route.request()
    if (req.method() !== 'POST') return route.continue()
    const call = req.postDataJSON()
    requests.push(call.method)
    if (call.method === 'getHealth' && fault === 'stale') {
      const response = await route.fetch()
      const body = await response.json()
      body.result.latestLedgerCloseTime = '1'
      return route.fulfill({ response, json: body })
    }
    if (hold && call.method === 'getLedgerEntries' && call.params.keys.length === 1) {
      const gate = hold
      hold = null
      delayed()
      await gate
    }
    return route.continue()
  })
  const address = page.locator('#vaultAddress')
  const example = (name) => page.locator('#examples [value=' + name + ']')
  const wait = (phase) =>
    page
      .locator('#verification[data-state="' + phase + '"]')
      .waitFor({ timeout: phase === 'Stale' ? 36000 : 25000 })
  const press = (selector) => page.locator(selector).press('Enter')
  const data = () => page.locator('#verifyFee,#verifyCap,#verifyNotice').allTextContents()
  const noTerms = async (phase) => {
    await wait(phase)
    assert.deepEqual(await data(), ['—', '—', '—'])
    assert.equal(await page.locator('#verifyStatus.good').count(), 0)
    assert.equal(await page.locator('#verifyLinks a').count(), phase === 'Ready' ? 0 : 1)
  }
  async function terms(ids, expected) {
    await wait('Verified')
    assert.equal(await address.inputValue(), ids.vault)
    assert.deepEqual(await data(), expected)
    const links = await page.locator('#verifyLinks a').evaluateAll((a) => a.map((x) => x.href))
    const base = 'https://stellar.expert/explorer/testnet/'
    assert.deepEqual(
      links.slice(0, 3),
      [ids.vault, ids.policy, ids.strategy].map((id) => base + 'contract/' + id),
    )
    assert.match(links[3], /^https:\/\/stellar\.expert\/explorer\/testnet\/ledger\/\d+$/)
    for (const id of ['network', 'connect', 'sign', 'history', 'receipt', 'exit', 'proof', 'alert'])
      assert.equal(await page.isVisible('#' + id), false, id)
    console.log(ids.vault.slice(0, 7), ...expected, links[3].split('/').pop())
  }
  const original = () => terms(p5.ids, ['18%', '20%', '3 minutes'])
  const second = () => terms(p6.config.ids, ['10%', '15%', '5 minutes'])
  const recovered = () => terms(p8.ids, ['11%', '12.5%', '2 minutes'])
  await page.goto(origin + '/#verify')
  await original()
  await page.screenshot({ path: '.build/verify-desktop.png', fullPage: true })
  for (const width of [1010, 901, 851, 795, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    assert(
      await page.evaluate(() => {
        const box = (id) => document.querySelector(id).getBoundingClientRect()
        const address = document.querySelector('#vaultAddress')
        return (
          document.documentElement.scrollWidth <= innerWidth &&
          address.clientHeight >= address.scrollHeight &&
          box('nav a.active').right <= box('nav a[href="#proof"]').left &&
          box('#verification').bottom < box('#verifyLimits').top &&
          (innerWidth > 850 || box('#verification').top >= box('#lookup').bottom)
        )
      }),
      'layout at ' + width,
    )
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await address.focus()
  await page.keyboard.press('Tab')
  assert(await page.locator('#lookup .primary').evaluate((el) => el === document.activeElement))
  await page.keyboard.press('Tab')
  assert(await example('original').evaluate((el) => el === document.activeElement))
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space')
  await second()
  await page.screenshot({ path: '.build/verify-mobile.png', fullPage: true })
  await address.fill('  ' + p8.ids.vault + ' ')
  await noTerms('Ready')
  await address.press('Enter')
  await recovered()

  const count = requests.length
  for (const bad of [
    '',
    p5.keys.saver,
    'C' + 'Q'.repeat(55),
    p8.ids.vault + 'X',
    '<img src=x onerror=alert(1)>',
  ]) {
    await address.fill(bad)
    await address.press('Enter')
    await noTerms('Ready')
    assert.equal(await address.getAttribute('aria-invalid'), 'true')
    assert(await page.isVisible('#addressError'))
  }
  assert.equal(requests.length, count)
  await address.fill(p5.ids.control)
  await address.press('Enter')
  await noTerms('Unknown')
  fault = 'stale'
  await example('original').click()
  await noTerms('Stale')
  fault = ''
  await example('second').click()
  await second()
  await page.context().setOffline(true)
  await noTerms('Offline')
  await example('recovered').click()
  await noTerms('Offline')
  await page.context().setOffline(false)
  await page.locator('#lookup .primary').click()
  await recovered()
  console.log('Keyboard, mobile, invalid addresses, control, stale RPC, offline and retry passed')

  // Block the older request until the newer example is already verified.
  const started = new Promise((resolve) => {
    delayed = resolve
  })
  hold = new Promise((resolve) => {
    release = resolve
  })
  await example('second').click()
  await Promise.race([
    started,
    page.waitForTimeout(7000).then(() => {
      throw Error('Expected a held discovery read')
    }),
  ])
  await noTerms('Checking')
  await example('original').click()
  await original()
  const older = page.waitForResponse(
    (res) =>
      res.request().method() === 'POST' && res.request().postDataJSON()?.method === 'getHealth',
  )
  release()
  await older
  await page.waitForLoadState('networkidle')
  await original()
  assert(requests.every((m) => ['getNetwork', 'getLedgerEntries', 'getHealth'].includes(m)))
  // Let the actual 30-second ledger window expire without a new request.
  const beforeExpiry = requests.length
  await noTerms('Stale')
  assert.equal(requests.length, beforeExpiry)
  console.log('Late response ignored and expired display cleared')

  await press('#originalDemo')
  await page.locator('#badge.good').waitFor()
  assert((await page.getAttribute('#contract', 'href')).endsWith(p5.ids.vault))
  assert.match(await page.innerText('#timeline'), /50 FTUSD withdrawn/)
  await page.locator('#simulate').click()
  await page.waitForFunction(() => document.querySelector('#output').textContent.match(/^\d/))
  await press('nav a[href="#verify"]')
  await original()
  assert.equal(await page.textContent('#output'), '— FTUSD')
  await example('recovered').click()
  await recovered()
  await press('nav a[href="#passport"]')
  await page.locator('#badge.good').waitFor()
  assert.equal(await page.innerText('#rate'), '18%')
  assert.equal(await page.isVisible('#sign'), false)
  assert((await page.getAttribute('#contract', 'href')).endsWith(p5.ids.vault))
  await page.locator('#network').click()
  await page.locator('#network').getByText('Mainnet').waitFor()
  await press('nav a[href="#verify"]')
  await recovered()
  await press('#originalDemo')
  await page.locator('#badge.good').waitFor()
  assert((await page.getAttribute('#contract', 'href')).endsWith(p5.ids.vault))
  assert(!requests.includes('sendTransaction'))
  assert.deepEqual(errors, [])
  console.log('Original preview and history stayed scoped. No transaction submitted.')
} finally {
  await browser.close()
}
