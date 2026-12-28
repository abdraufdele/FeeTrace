# P10 design decisions

P10 starts from P9 commit `e521420` on the local `p10-verify` branch. Its only new user task is to read a Stellar Testnet fee policy by vault address. The rows below record choices that the brief left open.

## Navigation and layout

| Choice | Alternatives considered | Rationale | Trade-off |
| --- | --- | --- | --- |
| Add **Verify vault** at `#verify` beside **Passport**. Keep the original landing page. | Replace Passport, or put a vault picker above the withdrawal form. | A separate page keeps the selected vault away from a funded action. The original demo remains one click away. | A fourth link needs a second header row sooner on tablets. |
| Put the address and examples first, followed by a blue fee card, source links and limits. Use two columns above 850 px and one below. | Modal, comparison table, or a result above the form. | The existing panel, wave artwork, badge and rules are familiar. Mobile reading order follows the form, result and supporting evidence. | Small screens require scrolling for source links and limits. |
| Keep the Testnet and read-only labels visible. Hide wallet and network controls here. | Disabled wallet controls or a second network selector. | The check needs no wallet or account. Selecting a network cannot accidentally change the scope. | Mainnet inspection still requires the original Passport page. |
| Include a link back to the original Testnet demo. Normal header navigation retains the previous Passport network. | Reuse the lookup address on return, or always reset the network. | The explicit demo link and history must always match the original vault. | A user returning from Mainnet sees a different network depending on which link they choose. |

## Input and results

| Choice | Alternatives considered | Rationale | Trade-off |
| --- | --- | --- | --- |
| Open with a live check of **Original**. **Second** and **Recovered** also check on selection. Highlight the selected address. | Empty initial form, fee labels on examples, or importing whole deployment receipts. | The three shortcuts contain public addresses only. Rates, managers and links come from verification at read time. The examples are neither a registry nor an endorsement. | Opening the page makes an RPC request, and example names do not describe current terms. |
| Keep the last submitted address in this tab’s page state. Preserve an edited draft without automatically submitting it. | Save addresses in storage or include them in shareable URLs. | A return can recheck a previously submitted address without persisting it or exposing it in the URL. | Reloading starts from the original example. The RPC learns which vault was checked. |
| Use a wrapping text field, explicit submit or Enter, and native example buttons with keyboard focus and pressed state. | A clipped single-line field, autocomplete or requests on each keystroke. | The full address stays inspectable. Trim surrounding whitespace and check the Stellar contract checksum locally before a request. Announce invalid input inline. | A multiline control acts as a single-address field. Partial addresses require correction. |
| Show the short address on the card and the full address in the field. Link validated addresses to Stellar Expert Testnet. Add manager, strategy and ledger links only with fresh proof. | Hide all links on failure or link a guessed manager. | The entered contract remains independently inspectable. No manager or ledger is inferred from examples. | A well-formed address can link to a nonexistent or unsupported contract. |
| Show current performance fee and cap as percentages. Use minutes for exact whole minutes and seconds otherwise. Show UTC ledger close and the 30-second window. | Round the delay, display basis points, or show proposed terms as current. | SDK formatting preserves integer precision. These are active terms. Proposed changes do not change them until execution. | No proposal timeline, withdrawal quote or historical returns for arbitrary addresses. |

## Evidence and isolation

| Choice | Alternatives considered | Rationale | Trade-off |
| --- | --- | --- | --- |
| Call the generalized `passport('testnet', address)` for all inputs. Preserve its `unknown` status with an optional stale indicator for a failed ledger clock check. | Duplicate ledger decoding in the UI, infer from error strings, or add a new top-level SDK status. | Existing consumers still fail closed. A clock outside the SDK window can be distinguished from missing or inconsistent proof. | A bad local clock can produce a stale result. Other failures intentionally share an unknown state. |
| Clear numbers, green badge, shield artwork and derived links on edits, checks, expiry, offline events and failures. Use status text and live announcements. | Keep last-known numbers with a warning or show cached replay. | An outdated rate must never look current. Unknown means verification could not be established. | A connection failure removes even a recently valid result. Reconnect and check again. |
| Reuse the app’s expiry timer and recheck freshness on visibility changes and page restore. Require a new check after expiry. | Continuous background polling or automatic retries. | Explicit checks bound traffic and make stale data visible. Pause the original demo’s background reads while verifying. | An open result expires even if the chain is healthy. |
| Increment an in-memory request number on each edit, request and route exit. Check the address, route and returned identity before rendering. | Lock the form or cancel RPC transport. | A late response cannot replace a newer choice. The SDK does not expose cancellation here. | Superseded reads can still use bandwidth. |
| Keep the verifier separate from demo credentials, history, quotes and signing. Invalidate a pending demo quote on entry and guard signing against a hidden Passport. | Carry the quote across pages or allow actions on a verified address. | The original demo’s signing pins and history stay tied to one vault. | Returning to the demo requires a fresh preview. Navigation cannot undo a transaction already submitted. |
| Use the existing Playwright and Chrome setup, live successful responses and negative-only faults. | Mock successful passports, add packages or repeat funded tests. | The tests exercise real discovery without a new transaction or a wallet. | RPC availability and current on-chain terms affect reproducibility. The three expected fee tuples reflect the recorded deployments. |
