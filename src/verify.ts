import { StrKey } from '@stellar/stellar-sdk'
import { fresh, passport, percent, vault, type Passport } from './sdk.ts'
import { icon } from './art.ts'

// Navigation shortcuts only. Every address goes through the same live passport read.
const examples: Record<string, string> = {
  original: vault,
  second: 'CA2YZEDUT52ZKBKRBQ2E4GIHO6435GUHXPSO3O5QK37VPT5OI46WM2VM',
  recovered: 'CC5OTADNBCG2HAKPBCJNG373L3EAF75VVCZGYSY4ENML2BU4OTM35KZ6',
}
type Verified = Extract<Passport, { status: 'verified' }>
const $ = (id: string) => document.getElementById(id)!
const notice = (s: number) =>
  s % 60 === 0
    ? s / 60 + (s === 60 ? ' minute' : ' minutes')
    : s + (s === 1 ? ' second' : ' seconds')
const messages = {
  Ready: 'Enter a vault address or choose an example to check its policy.',
  Checking: 'Reading the vault and its manager from Stellar Testnet…',
  Unknown: 'We couldn’t verify this policy. Check the address and connection, then try again.',
  Offline: 'You’re offline. Reconnect and verify again to see current terms.',
  Stale: 'The ledger is outside the freshness window. Verify again to get current terms.',
}

export function setupVerifier(explorer: (type: string, id: string) => string) {
  const form = $('lookup') as HTMLFormElement
  const input = $('vaultAddress') as HTMLTextAreaElement
  const choices = document.querySelectorAll<HTMLButtonElement>('#examples button')
  const status = $('verifyStatus')
  const links = $('verifyLinks')
  const waves = $('verifyWaves')
  waves.innerHTML = $('waves').innerHTML
  const submit = form.querySelector('button[type=submit]')!
  const address = () => input.value.trim()
  const valid = (id: string) => /^C[A-Z2-7]{55}$/.test(id) && StrKey.isValidContract(id)
  let revision = 0
  let current: Verified | undefined
  let checking = false
  let submitted = vault
  input.value = vault

  function link(title: string, type: string, id: string) {
    const a = document.createElement('a')
    a.href = explorer(type, id)
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    a.textContent = title + ' '
    const marker = document.createElement('i')
    marker.innerHTML = icon('external')
    a.append(marker)
    links.append(a)
  }

  function render(state: keyof typeof messages | Verified) {
    const result = typeof state === 'string' ? undefined : state
    const phase = typeof state === 'string' ? state : 'Verified'
    current = result
    const id = address()
    const showAddress = phase !== 'Ready' && valid(id)
    $('checkedAddress').textContent = showAddress
      ? id.slice(0, 7) + '…' + id.slice(-6)
      : 'Fee policy'
    $('verifyFee').textContent = result ? percent(result.fee) : '—'
    $('verifyCap').textContent = result ? percent(result.cap) : '—'
    $('verifyNotice').textContent = result ? notice(result.delay) : '—'
    waves.lastElementChild?.setAttribute('opacity', result ? '1' : '0')
    status.classList.toggle('good', !!result)
    status.textContent = phase === 'Offline' ? 'Unknown · Offline' : phase
    $('verification').dataset.state = phase
    checking = phase === 'Checking'
    submit.setAttribute('aria-disabled', String(checking))
    for (const button of choices)
      button.setAttribute('aria-pressed', String(examples[button.value] === id))
    links.replaceChildren()
    if (showAddress) link('Vault', 'contract', id)
    if (result) {
      link('Manager', 'contract', result.manager)
      link('Strategy', 'contract', result.strategy)
      link('Ledger ' + result.ledger, 'ledger', String(result.ledger))
    }
    links.hidden = !links.childElementCount
    $('verifyMessage').textContent =
      typeof state === 'string'
        ? messages[state]
        : 'Ledger closed at ' +
          new Date(state.time * 1000).toISOString().slice(11, 19) +
          ' UTC · Expires after 30s.'
  }

  function reset() {
    revision++
    input.removeAttribute('aria-invalid')
    $('addressError').textContent = ''
    render('Ready')
  }

  async function check() {
    const id = address()
    reset()
    const ticket = revision
    if (!valid(id)) {
      input.setAttribute('aria-invalid', 'true')
      $('addressError').textContent = 'Enter a valid Stellar contract address starting with C.'
      input.focus()
      return
    }
    input.value = id
    submitted = id
    if (!navigator.onLine) return render('Offline')
    render('Checking')
    // Older requests can finish after the user edits, changes examples or leaves.
    const result = await passport('testnet', id)
    if (ticket !== revision || address() !== id || location.hash !== '#verify') return
    if (!navigator.onLine) return render('Offline')
    if (result.status === 'unknown') return render(result.stale ? 'Stale' : 'Unknown')
    if (result.status !== 'verified' || result.network !== 'testnet' || result.vault !== id)
      return render('Unknown')
    if (!fresh(result)) return render('Stale')
    render(result)
  }

  input.oninput = reset
  input.onkeydown = (event) => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault()
      form.requestSubmit()
    }
  }
  form.onsubmit = (event) => {
    event.preventDefault()
    if (!checking) void check()
  }
  for (const button of choices)
    button.onclick = () => {
      input.value = examples[button.value]
      void check()
    }
  function expire() {
    if (current && !fresh(current)) render('Stale')
  }
  window.addEventListener('offline', () => {
    if (!$('verify').hidden && (current || checking)) {
      revision++
      render('Offline')
    }
  })
  document.addEventListener('visibilitychange', expire)
  window.addEventListener('pageshow', expire)
  return {
    expire,
    open() {
      if (address() === submitted) void check()
      else reset()
    },
    close: reset,
  }
}
