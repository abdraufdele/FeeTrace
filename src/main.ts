import { Networks, StrKey } from '@stellar/stellar-sdk'
import proof from '../evidence/testnet.json' with { type: 'json' }
import {
  receipt,
  passport,
  demoPassport,
  vault,
  mainVault,
  preview,
  withdraw,
  guard,
  fresh,
  units,
  format,
  percent,
  type Quote,
  type Passport,
} from './sdk.ts'
import { setupVerifier } from './verify.ts'
import { icon, art } from './art.ts'
const $ = (id: string) => document.getElementById(id)!
const text = (id: string, value: string) => ($(id).textContent = value)
const amount = $('amount') as HTMLInputElement
const btn = (id: string) => $(id) as HTMLButtonElement
const short = (s: string) => s.slice(0, 6) + '…' + s.slice(-5)
const at = (t: string | number | bigint) =>
  new Date(Number(t) * 1000).toISOString().slice(11, 19) + ' UTC'
const explorer = (type: string, id: string, main = false) =>
  'https://stellar.expert/explorer/' + (main ? 'public' : 'testnet') + '/' + type + '/' + id
const link = (title: string, href: string) =>
  '<a target="_blank" rel="noopener" href="' +
  href +
  '">' +
  title +
  ' <i>' +
  icon('external') +
  '</i></a>'
const tx = (name: keyof typeof proof.tx, title?: string) =>
  link(title ?? '#' + proof.tx[name].ledger, explorer('tx', proof.tx[name].hash))
const row = (name: string, value: string) =>
  '<div class="row detail"><span>' + name + '</span><b>' + value + '</b></div>'
const { ids, keys } = proof
let main = false,
  account = '',
  state: Passport | undefined,
  quote: Quote | undefined,
  version = 0,
  loadId = 0,
  busy = false,
  signing = false
const owner = () => account || keys.saver
art()
const verifier = setupVerifier(explorer)
function alertUser(s = '') {
  text('alert', s)
  $('alert').hidden = !s || location.hash === '#verify'
}
function invalidate(msg = '') {
  version++
  quote = undefined
  busy = false
  text('balance', '')
  text('error', msg)
  text('quoteInfo', '')
  text('output', '— FTUSD')
  $('sign').hidden = true
  buttons()
}
function buttons() {
  btn('simulate').disabled = busy || signing || state?.status !== 'verified' || !fresh(state)
  btn('simulate').innerHTML =
    (busy ? 'Simulating…' : quote ? 'Refresh preview' : 'Preview withdrawal') +
    ' <i>' +
    icon('arrow') +
    '</i>'
  for (const id of ['network', 'connect', 'refresh', 'sign']) btn(id).disabled = signing
  amount.disabled = signing
}
function walletLabel() {
  $('connect').querySelector('span')!.textContent = account ? 'Disconnect' : 'Connect wallet'
  text('owner', account ? 'Connected wallet' : 'Demo account')
  text('account', short(owner()) + ' ↗')
  ;($('account') as HTMLAnchorElement).href = explorer('account', owner())
  text(
    'desc',
    account
      ? 'Check the exact payout before signing on Testnet.'
      : 'Simulate an exit with a funded Testnet account.',
  )
}
function renderState() {
  const ok = state?.status === 'verified'
  $('badge').classList.toggle('good', ok)
  $('waves').lastElementChild?.setAttribute('opacity', ok ? '1' : '0')
  $('badge').innerHTML = ok
    ? '<i>' + icon('shield') + '</i> Verified policy'
    : state
      ? 'No verified policy'
      : 'Status unknown'
  text('rate', state ? percent(state.fee) : '—')
  text('cap', state?.status === 'verified' ? percent(state.cap) : '—')
  text('delay', state?.status === 'verified' ? state.delay / 60 + ' minutes' : '—')
  $('freshness').innerHTML = state
    ? '<span class="dot"></span> ' +
      link('Ledger ' + state.ledger, explorer('ledger', String(state.ledger), main)) +
      ' · ' +
      at(state.time)
    : 'Live evidence unavailable'
  $('history').hidden = main
  if (!main) {
    const q = state?.status === 'verified' ? state.pending : null
    text(
      'phase',
      !state
        ? 'Unknown'
        : q
          ? BigInt(state.time) >= q.earliest
            ? 'Eligible'
            : 'Scheduled'
          : 'No pending change',
    )
    const step = (ico: string, title: string, when: string, end: string) =>
      '<div class="step"><i>' +
      icon(ico) +
      '</i><div><b>' +
      title +
      '</b><small>' +
      when +
      '</small></div>' +
      end +
      '</div>'
    const date = (t: bigint) => new Date(Number(t) * 1000).toLocaleString()
    $('timeline').innerHTML = q
      ? step('calendar', percent(q.old) + ' → ' + percent(q.new) + ' proposed', date(q.scheduled), '') +
        step('clock', 'Earliest execution', date(q.earliest), '') +
        '<p>The current rate applies until execution is confirmed.</p>'
      : '<p>27 Dec 2026 · Confirmed Testnet history</p>' +
        step(
          'calendar',
          '10% → 18% proposed',
          at(proof.tx.schedule.time) + ' · 3 min notice',
          tx('schedule'),
        ) +
        step(
          'out',
          '50 FTUSD withdrawn',
          at(proof.tx.noticeExit.time) + ' · During notice',
          tx('noticeExit'),
        ) +
        step(
          'check',
          '18% fee activated',
          at(proof.tx.execute.time) + ' · Old fee locked first',
          tx('execute'),
        )
  }
}
async function refresh() {
  if (location.hash === '#verify') return
  const n = ++loadId
  btn('refresh').disabled = true
  const p = await (main ? passport('mainnet', mainVault) : demoPassport())
  if (n !== loadId) return
  if (p.status === 'unknown') {
    state = undefined
    invalidate('Preview requires a fresh Testnet passport.')
  } else {
    if (state && p.ledger < state.ledger) {
      state = undefined
      invalidate('Ledger moved backwards. Refresh.')
      renderState()
      return
    }
    if (
      state &&
      (state.fee !== p.fee ||
        state.status !== p.status ||
        p.ledger < state.ledger ||
        (state.status === 'verified' &&
          p.status === 'verified' &&
          (state.lastId !== p.lastId || !!state.pending !== !!p.pending)))
    )
      invalidate()
    state = p
    if (!quote && !busy && $('error').textContent?.startsWith('Preview requires')) text('error', '')
  }
  renderState()
  buttons()
}
function network() {
  state = undefined
  account = ''
  invalidate()
  alertUser()
  walletLabel()
  $('network').querySelector('span')!.textContent = main ? 'Mainnet' : 'Testnet'
  text('name', main ? 'Palta Vault' : 'FTUSD Savings')
  text('provider', main ? 'DeFindex · Mainnet' : 'DeFindex · Testnet · Synthetic yield')
  text('risk', main ? 'Mainnet · Read-only' : 'Testnet · Synthetic yield · No real funds')
  ;($('contract') as HTMLAnchorElement).href = explorer('contract', main ? mainVault : vault, main)
  $('exit').hidden = $('receipt').hidden = $('connect').hidden = main
  $('readOnly').hidden = !main
  text('confirmed', '')
  renderState()
  text('badge', 'Checking policy')
  text('freshness', 'Checking Stellar RPC…')
  void refresh()
}
function route() {
  const page = ['verify', 'proof', 'developers'].includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : 'passport'
  const leavingVerifier = !$('verify').hidden && page !== 'verify'
  for (const id of ['passport', 'verify', 'proof', 'developers']) $(id).hidden = id !== page
  for (const a of document.querySelectorAll('nav a')) {
    const active = a.getAttribute('href') === '#' + page
    a.classList.toggle('active', active)
    if (active) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  }
  if (page === 'verify') {
    loadId++
    invalidate()
    alertUser()
    verifier.open()
  } else if (leavingVerifier) {
    verifier.close()
    void refresh()
  }
  $('network').hidden = page !== 'passport'
  $('connect').hidden = page !== 'passport' || main
  text(
    'risk',
    main && page === 'passport' ? 'Mainnet · Read-only' : 'Testnet · Synthetic yield · No real funds',
  )
  window.scrollTo(0, 0)
}
$('network').onclick = () => {
  main = !main
  network()
}
$('originalDemo').onclick = () => {
  if (main) {
    main = false
    network()
  }
}
$('refresh').onclick = () => void refresh()
window.addEventListener('hashchange', route)
amount.oninput = () => invalidate()
const wallet = {
  async account() {
    const api = await import('@stellar/freighter-api')
    const [net, user] = await Promise.all([api.getNetworkDetails(), api.getAddress()])
    guard(
      net.networkPassphrase === Networks.TESTNET && StrKey.isValidEd25519PublicKey(user.address),
      'Select Stellar Testnet in Freighter.',
    )
    return user.address
  },
  async sign(xdr: string, address: string) {
    const api = await import('@stellar/freighter-api')
    const res = await api.signTransaction(xdr, { address, networkPassphrase: Networks.TESTNET })
    guard(!res.error && res.signerAddress === address && res.signedTxXdr, 'Freighter did not sign.')
    return res.signedTxXdr
  },
}
$('connect').onclick = async () => {
  alertUser()
  invalidate()
  text('confirmed', '')
  if (account) {
    account = ''
    walletLabel()
    return
  }
  const n = version
  try {
    const api = await import('@stellar/freighter-api')
    guard((await api.isConnected()).isConnected)
    const access = await api.requestAccess(),
      a = await wallet.account()
    guard(!access.error && a === access.address)
    if (n === version && !main) {
      account = a
      walletLabel()
    }
  } catch {
    alertUser('Connect Freighter on Stellar Testnet, or keep using the signed-out demo.')
  }
}
$('form').onsubmit = async (ev) => {
  ev.preventDefault()
  if ($('passport').hidden || btn('simulate').disabled) return
  invalidate()
  const n = version
  busy = true
  buttons()
  try {
    const shares = units(amount.value)
    const result = await preview({ account: owner(), shares, vault, network: 'testnet' })
    if (n !== version || !fresh(result)) return
    quote = result
    text('balance', format(result.balance) + ' FTV available')
    text('output', format(result.min) + ' FTUSD')
    text(
      'quoteInfo',
      'Minimum ' +
        format(result.min) +
        ' FTUSD · Ledger ' +
        result.ledger +
        ' · ' +
        at(result.time) +
        ' · Valid until ' +
        at(Math.min(result.time + 30, result.expiry)) +
        ' · Max fee ' +
        format(result.maxFee) +
        ' test XLM. Liquidity is not reserved.',
    )
    $('sign').hidden = !account
  } catch (e) {
    if (n === version)
      invalidate(
        e instanceof Error && e.message.length < 85
          ? e.message
          : 'Simulation failed. Check the account and try again.',
      )
  } finally {
    if (n === version) {
      busy = false
      buttons()
    }
  }
}
$('sign').onclick = async () => {
  if (!quote || !account || signing || main || $('passport').hidden) return
  const n = version,
    q = quote
  signing = true
  buttons()
  text('error', 'Checking Freighter and simulating again…')
  try {
    const r = await withdraw(
      q,
      wallet,
      () =>
        version === n &&
        !$('passport').hidden &&
        !main &&
        amount.value !== '' &&
        units(amount.value) === q.shares &&
        account === q.account &&
        !!state &&
        fresh(state),
      (hash) => {
        $('confirmed').innerHTML = link('Check submission', explorer('tx', hash))
      },
    )
    $('confirmed').innerHTML =
      '<b>Confirmed withdrawal</b>' +
      row('Shares burned', format(r.shares) + ' FTV') +
      row('Received', format(r.received) + ' FTUSD') +
      row('Network fee', format(r.fee) + ' test XLM') +
      link('Ledger ' + r.ledger, explorer('tx', r.hash))
    invalidate()
  } catch {
    invalidate('No confirmed receipt. Check the transaction if submitted before retrying.')
  } finally {
    signing = false
    buttons()
    void refresh()
  }
}
setInterval(() => {
  verifier.expire()
  if (state && !fresh(state)) {
    state = undefined
    invalidate('Ledger expired. Refresh the passport.')
    renderState()
  }
  if (quote && !fresh(quote)) invalidate('Preview expired. Run a new simulation.')
}, 1000)
setInterval(async () => {
  if (document.hidden || location.hash === '#verify') return
  void refresh()
  if (account && !signing) {
    const prev = account
    if ((await wallet.account().catch(() => null)) !== prev && account === prev) {
      account = ''
      invalidate('Wallet changed. Reconnect on Testnet.')
      walletLabel()
    }
  }
}, 15000)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    if (state && !fresh(state)) {
      state = undefined
      renderState()
      invalidate()
    } else if (quote && !fresh(quote)) invalidate()
    void refresh()
  }
})
$('receipt').innerHTML =
  '<h2><i class="tile">' +
  icon('receipt') +
  '</i> Confirmed exit</h2><p>27 Dec 2026 · Testnet during notice</p>' +
  row('Shares burned', '50 FTV') +
  row('Saver received', '50 FTUSD') +
  row('Network fee', format(BigInt(proof.tx.noticeExit.feeStroops)) + ' test XLM') +
  tx('noticeExit', 'View receipt') +
  ' &nbsp; · &nbsp; <a href="#proof">See all proof →</a>'
$('receipt').insertAdjacentHTML(
  'beforeend',
  '<div><button id="verifyReceipt">Check receipt on Testnet</button><div id="checked" class="fine" role="status"></div></div>',
)
$('verifyReceipt').onclick = async () => {
  btn('verifyReceipt').disabled = true
  text('checked', 'Checking confirmed events…')
  try {
    const record = proof.tx.noticeExit,
      intent = proof.noticeExitIntent
    const r = await receipt(record.hash, {
      account: keys.saver,
      shares: BigInt(intent.shares),
      min: BigInt(intent.min),
      ledger: intent.ledger,
    })
    guard(
      r &&
        r.ledger === record.ledger &&
        r.received === BigInt(record.result[0]) &&
        r.fee === BigInt(record.feeStroops),
    )
    text('checked', 'Burn and transfer matched ledger ' + r.ledger + '.')
  } catch {
    text('checked', 'Live confirmation unavailable. Showing the dated record only.')
  } finally {
    btn('verifyReceipt').disabled = false
  }
}
$('proof').innerHTML =
  '<div class="heading"><div><h1>On-chain proof</h1><p>27 Dec 2026 · Stellar Testnet · Controlled synthetic yield</p></div></div><div class="grid"><div class="panel"><h2>What happened to the fee?</h2><p>Both DeFindex vaults began at 10%. The control manager changed it to 25% immediately. FeeTrace capped the other vault at 20% and required three minutes of notice.</p>' +
  (
    [
      'controlChange',
      'deposit',
      'invest',
      'schedule',
      'noticeDeposit',
      'noticeExit',
      'harvest',
      'execute',
      'distribute',
      'postExit',
    ] as const
  )
    .map((key, j) =>
      row(
        [
          'Control changed to 25%',
          '400 FTUSD deposited',
          '315.36 FTUSD invested',
          '18% proposed',
          '10 FTUSD deposited',
          '50 FTUSD withdrawn',
          'Synthetic gain harvested',
          '18% activated',
          'Fee distributed',
          '10.0000068 FTUSD withdrawn',
        ][j],
        tx(key),
      ),
    )
    .join('') +
  '<h3 style="margin-top:24px">Failed simulations</h3><p>No transactions submitted. The cap, early execution, direct fee change, manager rotation, upgrade and replay checks all rejected the calls.</p>' +
  Object.entries(proof.simulations)
    .map(([k, s]) =>
      row(
        (
          {
            aboveCap: 'Above cap',
            early: 'Early execution',
            directFee: 'Direct fee change',
            rotation: 'Manager rotation',
            upgrade: 'Vault upgrade',
            replay: 'Replay',
          } as Record<string, string>
        )[k],
        s.error.replace('HostError: Error', '') + ' · #' + s.ledger,
      ),
    )
    .join('') +
  '</div><div class="stack"><article class="panel"><h2>Old rate applied first</h2><p>FTUSD base units · 7 decimal places</p>' +
  row('Synthetic gain', '2,750') +
  row('Fee locked at 10%', '275') +
  row('Vault receiver', '207') +
  row('Protocol share', '68') +
  '<p>The protocol receives 25% of the performance fee, rounded down. Its cut is included in the 275 units. Only gains recognized at the checkpoint count.</p></article><article class="panel"><h2>Deployment record</h2><p>Both vaults had upgrades disabled. The covenant managed the protected vault.</p>' +
  Object.entries(ids)
    .map(([name, id]) => row(name, link(short(id), explorer('contract', id))))
    .join('') +
  '<details><summary>WASM hashes</summary>' +
  Object.entries(proof.wasm)
    .map(([name, h]) => '<p>' + name + '<br><code>' + h + '</code></p>')
    .join('') +
  '</details><p><a href="' +
  URL.createObjectURL(new Blob([JSON.stringify(proof, null, 2)], { type: 'application/json' })) +
  '" download="feetrace-testnet.json">Download evidence JSON</a></p></article></div></div>'
$('developers').innerHTML =
  '<div class="heading"><div><h1>Earn integration</h1><p>Read the policy before offering an exit.</p></div></div><article class="panel"><h2>TypeScript SDK</h2><p>Use src/sdk.ts with @stellar/stellar-sdk 17.5.0. Amounts use seven decimal places.</p><pre><code>const state = await passport("testnet", vault)\nif (state.status !== "verified") return\n\nconst quote = await preview({\n  network: "testnet", vault, account,\n  shares: units("10")\n})\nconsole.log(format(quote.min), "FTUSD")</code></pre><p>On Mainnet use passport("mainnet", mainVault) for a read-only check. Unknown means the evidence was unavailable, stale or inconsistent. Unverified means no recognized FeeTrace policy.</p><p>A verified policy limits performance fee changes only. It cannot guarantee liquidity, returns or principal. The preview requires enough idle funds and expires within 30 seconds.</p></article>'
network()
route()
