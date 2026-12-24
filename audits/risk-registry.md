# AWallet (Biatec Wallet) — Risk Registry

Living, cumulative record of security/code-audit risks identified for this
repository. Individual point-in-time reports live in `audits/reports/`; this file
is the current, deduplicated view across all of them. See
`audits/ai-audit-instructions.md` for the methodology used to produce and update
this registry — **do not hand-edit this file outside of running that audit
process**, so it stays a faithful summary of dated reports.

Never delete a row. When a risk is fixed, set Status to `Closed` and keep the row
(with the closing commit/report noted) for historical traceability.

## Registry provenance (update every audit)

| Field                                  | Value                                              |
| -------------------------------------- | -------------------------------------------------- |
| Last updated by audit report           | `audits/reports/2026-12-24-269f6a0-opus-5-6.md` |
| Last updated (audited commit)          | `269f6a0e484699087efc9e7e26ea6ed6bceca372` |
| Last updated (commit date)             | `2026-11-23` |
| Last updated (AWallet package version) | `2.0.0`                                            |
| Last updated by                        | `claude-opus-5-6`                                 |
| Instructions file version used         | `e0b7178`                                          |

## How to read this table

- **ID** — stable identifier, `AW-YYYY-NNN`, assigned in order of first discovery.
  Never reused, even if closed.
- **Severity** — per the scale in `ai-audit-instructions.md` §4 (Critical/High/Medium/Low/Informational).
- **5yr misuse probability** — the auditor's qualitative-to-quantitative estimate of
  the likelihood this risk is actually exploited/misused (by any attacker, against
  any user of this wallet) at some point within 5 years of the audit date, _if left
  unremediated_. Expressed as a band + rough % for comparability across audits:
  - **Very Low** (<2%) — theoretical, no known technique or realistic attacker motive.
  - **Low** (2-10%) — plausible but requires uncommon preconditions or high attacker effort.
  - **Medium** (10-35%) — realistic given current attacker tooling/incentives (e.g. known DApp-spoofing techniques, common misconfig).
  - **High** (35-70%) — actively exploited pattern elsewhere in the wallet ecosystem, or trivial to automate at scale.
  - **Very High** (>70%) — expect exploitation is highly likely absent a fix, e.g. a public, working exploit already exists for this exact pattern.
    This is re-assessed at every audit touching the risk — attacker techniques and the
    wallet's own exposure (user count, integrations) change over time, so probability
    is not fixed at time of discovery.
- **Status** — `Open` / `Mitigated` (reduces but doesn't eliminate) / `Closed` (fixed) / `Accepted` (risk acknowledged, deliberately not fixed — must include rationale).
- **First identified** — report + audited commit where first raised.
- **Last reviewed** — most recent report + commit that re-assessed this row.

## Risk register

| ID          | Title                                                                                                                                                                                                                                                                                                                    | Severity          | 5yr misuse probability                                              | Status    | Affected area                                                                                                                                                                            | First identified                                                | Last reviewed                                                                                                                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- | ------------------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AW-2026-001 | No warning/display for `closeRemainderTo`/`assetCloseTo` in any signing surface                                                                                                                                                                                                                                          | Critical          | High (~50%)                                                         | Closed    | `store/wc.ts`, `pages/Sign.vue`, `pages/SignAll.vue`, `components/ConnectRequestsTable.vue`                                                                                              | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)                                                                                                                                            |
| AW-2026-002 | Weak KDF (single-round MD5 via CryptoJS passphrase overload) for wallet-at-rest encryption                                                                                                                                                                                                                               | High              | Medium (~20%)                                                       | Closed    | `store/wallet.ts`, `scripts/encoding/walletCrypto.ts`                                                                                                                                    | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)                                                                                                                                            |
| AW-2026-003 | Full private key material logged to console on every account switch                                                                                                                                                                                                                                                      | High              | Low (~8%)                                                           | Closed    | `store/wallet.ts`                                                                                                                                                                        | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)                                                                                                                                            |
| AW-2026-004 | Addresses truncated to 4+4 chars in signing UI; full value hover-only (no mobile access)                                                                                                                                                                                                                                 | High              | Medium (~15%)                                                       | Closed    | `components/AlgorandAddress.vue`                                                                                                                                                         | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)                                                                                                                                            |
| AW-2026-005 | Self-originated payments trust configured node's genesis data with no cross-check                                                                                                                                                                                                                                        | High              | Low (~5%, post-mitigation)                                          | Mitigated | `store/algod.ts`, `pages/Pay.vue`                                                                                                                                                        | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated; library-built paths confirmed checked; validity window not checked (AW-2026-135) |
| AW-2026-006 | Unsanitized `href`/missing `rel=noopener` on WalletConnect v1 peer link                                                                                                                                                                                                                                                  | High              | Low (~8%)                                                           | Closed    | `pages/Connect.vue`                                                                                                                                                                      | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)                                                                                                                                            |
| AW-2026-007 | `SignAll.vue` rekeyTo column bound to nonexistent field, always blank                                                                                                                                                                                                                                                    | Medium            | Low (~5%)                                                           | Closed    | `pages/SignAll.vue`                                                                                                                                                                      | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)                                                                                                                                            |
| AW-2026-008 | WalletConnect `verifyContext` domain-verification signal received but never surfaced                                                                                                                                                                                                                                     | Medium            | Medium (~15%)                                                       | Closed    | `store/wc.ts`, `pages/Connect.vue`                                                                                                                                                       | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)                                                                                                                                            |
| AW-2026-009 | Session approval defaults to granting all accounts across all networks                                                                                                                                                                                                                                                   | Medium            | Medium (~15%)                                                       | Closed    | `pages/Connect.vue`, `store/wc.ts`                                                                                                                                                       | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)                                                                                                                                            |
| AW-2026-010 | Custom algod/indexer endpoints fully user-editable, no validation/warning                                                                                                                                                                                                                                                | Medium            | Low (~10%, raised — now also feeds pre-sign simulation AW-2026-039) | Open | `store/config.ts`, `pages/Settings.vue`                                                                                                                                                  | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open, unchanged |
| AW-2026-011 | Auto-selected public node/indexer list fetched unauthenticated, unpinned (now also feeds the AW-2026-005 genesis cross-check and AW-2026-039 simulation)                                                                                                                                                                 | Medium            | Low (~10%, raised)                                                  | Open | `store/publicData.ts`, `store/config.ts`, `store/algod.ts`                                                                                                                               | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open, unchanged |
| AW-2026-012 | 5-min session timeout exists and auto-logs-out, but "Continue Session" needs no password re-entry (description corrected 2026-07-10 — prior wording overstated "no timeout")                                                                                                                                             | Medium            | Low (~10%)                                                          | Open      | `components/Footer.vue`, `store/wallet.ts` (`prolong`/`logout`)                                                                                                                          | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open; a vanity search also keeps the session alive after its page is left (AW-2026-137) |
| AW-2026-013 | Reverse tabnabbing: WC v2 peer links lack `rel="noopener noreferrer"`                                                                                                                                                                                                                                                    | Medium            | Low (~5%)                                                           | Closed    | `pages/Connect.vue`                                                                                                                                                                      | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)                                                                                                                                            |
| AW-2026-014 | Rekey warning styling inconsistent; WC batch table lacks visual emphasis                                                                                                                                                                                                                                                 | Low               | Low (~5%)                                                           | Closed    | `components/ConnectRequestsTable.vue`                                                                                                                                                    | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)                                                                                                                                            |
| AW-2026-015 | No Content-Security-Policy anywhere in the deployment stack                                                                                                                                                                                                                                                              | Low–Medium        | Low (~8%)                                                           | Open | `index.html`, `docker/default.conf` (X-Frame-Options only), K8s ingress, no vercel.json                                                                                                  | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open, unchanged |
| AW-2026-016 | `approveSession` grants all networks regardless of DApp's requested namespaces                                                                                                                                                                                                                                           | Low               | Very Low (<2%)                                                      | Open      | `store/wc.ts`, `store/wcClient.ts`                                                                                                                                                       | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open, unchanged |
| AW-2026-017 | WC v1 path hardcodes mainnet chainId 4160 regardless of active network                                                                                                                                                                                                                                                   | Low               | Very Low (<2%)                                                      | Open      | `shared/wc.ts:236`                                                                                                                                                                       | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open, unchanged (now `shared/wc.ts:181`) |
| AW-2026-018 | Genesis hash/ID shown in WC detail view but not actively cross-validated                                                                                                                                                                                                                                                 | Low               | Very Low (<2%)                                                      | Closed    | `components/ConnectRequestsTable.vue`                                                                                                                                                    | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)                                                                                                                                            |
| AW-2026-019 | Unbounded recursion in `getSK` on multi-hop rekey cycle (DoS)                                                                                                                                                                                                                                                            | Low               | Very Low (<2%)                                                      | Closed    | `store/wallet.ts`                                                                                                                                                                        | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)                                                                                                                                            |
| AW-2026-020 | Dev-mode raw `sk` JSON dump on Export page, ambiguously labeled                                                                                                                                                                                                                                                          | Low               | Very Low (<2%)                                                      | Closed    | `pages/Account/Export.vue`                                                                                                                                                               | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)                                                                                                                                            |
| AW-2026-021 | ARC-14 auth token lacks explicit endpoint/audience/timestamp binding                                                                                                                                                                                                                                                     | Medium            | Low (~8%)                                                           | Open      | `store/arc14.ts`, `scripts/encoding/arc14.ts`, `pages/Arc14.vue`                                                                                                                         | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open; logins of multisig/Ledger accounts are now stored in memory and reused until expiry, cleared on logout |
| AW-2026-022 | Production deploy workflow has no build/test gate of its own                                                                                                                                                                                                                                                             | Medium            | Low (~5%)                                                           | Open      | `.github/workflows/awallet-main.yml`                                                                                                                                                     | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open, unchanged |
| AW-2026-023 | Unused, name-confusable dependency `cryptojs@2.5.3`                                                                                                                                                                                                                                                                      | Low               | Very Low (<2%)                                                      | Closed    | `package.json`                                                                                                                                                                           | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)                                                                                                                                            |
| AW-2026-024 | Legacy WalletConnect v1 client still a direct dependency (still source of high `pnpm audit` advisories via `ws`/`bn.js`)                                                                                                                                                                                                 | Medium | Low (~8%) | Open | `package.json`, `shared/wc.ts`                                                                                                                                                           | `2026-07-09-4f915d4.md` @ `4f915d4` (2026-07-09)                | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open; its `decode-uri-component` is the one advisory reachable in the bundle (tab freeze) |
| AW-2026-025 | `changePassword` silently reverts: old password remains in session state and re-encrypts wallet on next auto-save                                                                                                                                                                                                        | High              | Medium (~25%, triggered by normal use, no attacker needed)          | Closed    | `store/wallet.ts` (`changePassword`/`saveWallet`/`setIsOpen`), `pages/Settings.vue`                                                                                                      | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)        | `2026-07-10-4483920-sonnet-5.md` @ `4483920` (2026-07-10) — fix commit `770dc8d`, re-verified                                                                                                       |
| AW-2026-026 | In-memory session password wrapped with legacy CryptoJS keyed from localStorage (obfuscation only); dead `rs2` key                                                                                                                                                                                                       | Low               | Very Low (<2%)                                                      | Open | `store/wallet.ts`, localStorage `rs1`/`rs2`                                                                                                                                              | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)        | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open, unchanged |
| AW-2026-027 | PBKDF2 derived-key cache never cleared on logout (decryption capability outlives session)                                                                                                                                                                                                                                | Low               | Very Low (<2%)                                                      | Closed    | `scripts/encoding/walletCrypto.ts`, `store/wallet.ts` (`logout`, `destroyWallet`)                                                                                                        | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)        | `2026-07-10-4483920-sonnet-5.md` @ `4483920` (2026-07-10) — fix commit `770dc8d`, re-verified                                                                                                       |
| AW-2026-028 | Known CVEs in transitive deps (mostly via WC v1 chain, `universal-provider-with-algorand@2.14` and `xhd-wallet-api>jest/ajv`) + unused `page` package; `pnpm audit --prod` at 8001781: 3 high / 5 moderate / 4 low (12 total) | Low               | Low (~3%)                                                           | Open | `package.json`, `pnpm-lock.yaml`                                                                                                                                                         | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)        | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open; 34 production advisories (3 critical, 16 high, 12 moderate, 3 low) with an unchanged lockfile; one reachable in the bundle (`decode-uri-component`, DoS) |
| AW-2026-035 | `pnpm run build` fails at HEAD: `typescript@7.0.2` bump breaks `vue-tsc` (`exports` map) and bare `tsc` (removed `moduleResolution`/`baseUrl`)                                                                                                                                                                           | High              | Low (~5%, availability not exploit risk)                            | Closed    | `package.json`, `tsconfig.json`, `docker/Dockerfile`                                                                                                                                     | `2026-07-10-4483920-sonnet-5.md` @ `4483920` (2026-07-10)       | `2026-07-16-6f2b077-fable-5.md` @ `6f2b077` (2026-07-16) — fix commit `57a1002`, build re-run clean                                                                                                 |
| AW-2026-036 | New `/changelog` page renders `CHANGELOG.md` via unescaped markdown-to-HTML into `v-html` (latent stored XSS if the file ever contains `<`/`>`/`&`); sibling `v-html` sink added in `Footer.vue` is currently inert but shares the pattern                                                                               | Medium            | Low (~8%)                                                           | Closed    | `pages/Changelog.vue`, `components/Footer.vue`                                                                                                                                           | `2026-07-10-4483920-sonnet-5.md` @ `4483920` (2026-07-10)       | `2026-07-16-6f2b077-fable-5.md` @ `6f2b077` (2026-07-16) — fix commit `57a1002`, re-verified in source                                                                                              |
| AW-2026-037 | Redesigned `/faq` renders locale-file answer strings (with intentional embedded `<a>` HTML) through `v-html` — all 10 `src/locales/*.json` files join the XSS trust boundary; translation PRs are a realistic low-scrutiny vector; no live payload today (all anchors hardcoded trusted domains + `noopener noreferrer`) | Medium            | Low (~5%)                                                           | Closed    | `pages/FAQ.vue`, `src/locales/*.json` (`faq.categories.*.a*`)                                                                                                                            | `2026-07-16-6f2b077-fable-5.md` @ `6f2b077` (2026-07-16)        | `2026-07-30-4cb0443-grok-4-5.md` @ `4cb0443` (2026-07-30) — verified Closed: `<i18n-t>` + hardcoded slot URLs; no answer `v-html`                                                                   |
| AW-2026-038 | WalletConnect client no longer auto-initializes (commit `9471074` removed `App.vue` bootstrap): approved-session sign requests silently unreceived until user clicks "Init WC" on `/account/connect`                                                                                                                     | Low               | Very Low (<2%)                                                      | Closed    | `App.vue` (removal retained), `pages/Connect.vue` init button, `CLAUDE.md` intentional-init policy                                                                                       | `2026-07-16-6f2b077-fable-5.md` @ `6f2b077` (2026-07-16)        | `2026-07-30-4cb0443-grok-4-5.md` @ `4cb0443` (2026-07-30) — Closed as intentional design (not restored auto-init); residual UX: show "not listening" state                                          |
| AW-2026-039 | Pre-sign algod simulation UI can over-assert "actual" outcome; results fully trusted from configured node (compounds 010/011); unsigned intent always sent to node                                                                                                                                                       | Medium            | Low (~12%, reduced post-mitigation)                                 | Mitigated | `store/algod.ts` (`simulateTransactionGroups`), `components/TransactionGroupSimulation.vue`, `components/SwapRouteDiagram.vue`, `ConnectRequestsTable.vue`, `SignAll.vue`, swap sim copy | `2026-07-30-4cb0443-grok-4-5.md` @ `4cb0443` (2026-07-30)       | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-040 | Hardcoded shared Deflex API key in client source used for all default swap quotes                                                                                                                                                                                                                                        | Low               | Low (~8%)                                                           | Mitigated | `scripts/aggregators/deflex.ts`                                                                                                                                                          | `2026-07-30-4cb0443-grok-4-5.md` @ `4cb0443` (2026-07-30)       | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-041 | ARC-56 registry JSON fetched without integrity pin/signature (display-metadata poisoning only)                                                                                                                                                                                                                           | Low               | Very Low (~3%)                                                      | Mitigated | `scripts/arc56/registry.ts`, `scripts/arc56/decode.ts`, `Arc56CallDetails.vue`                                                                                                           | `2026-07-30-4cb0443-grok-4-5.md` @ `4cb0443` (2026-07-30)       | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-042 | Residual reverse-tabnabbing: some `target="_blank"` links still lack `rel="noopener noreferrer"` (Login/NewWallet translate wiki, ScheduledPayments xGov)                                                                                                                                                                | Low               | Very Low (~2%)                                                      | Closed    | `components/Login.vue`, `components/NewWallet.vue`, `pages/Account/ScheduledPayments.vue`, `pages/Donation.vue`, `pages/PaymentGateway.vue`                                              | `2026-07-30-4cb0443-grok-4-5.md` @ `4cb0443` (2026-07-30)       | `2026-08-04-7564250-fable-5.md` @ `7564250` (2026-08-04) — fix pass now committed; repo-wide grep re-run at HEAD confirms all 20 remote `target="_blank"` anchors carry `rel="noopener noreferrer"` |
| AW-2026-043 | DEX aggregator transactions are shape-validated before raw-key signing, but ordinary payments/asset transfers remain unbounded by the approved amount, receiver, or net economic effect                                                                                                                                  | Critical          | Low (~8%, post-mitigation)                                          | Mitigated | `scripts/aggregators/validate.ts`, `scripts/aggregators/{biatec,folks,deflex}.ts`                                                                                                        | `2026-08-04-7564250-fable-5.md` @ `7564250` (2026-08-04)        | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated; signed through the normal signer, transactions for another network refused; receiver and amount still unbounded |
| AW-2026-044 | ARC-60 domain is cross-checked against WalletConnect peer metadata, but peer metadata is DApp-supplied and request `verifyContext` is ignored                                                                                                                                                                            | High              | Medium (~15%, post-mitigation)                                      | Mitigated | `scripts/encoding/arc60.ts`, `store/wc.ts`, `store/signer.ts`, `components/ConnectSignDataRequestsTable.vue`                                                                             | `2026-08-04-7564250-fable-5.md` @ `7564250` (2026-08-04)        | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-045 | Biatec swap `execute()` still re-fetches a route different from the preview; a slippage minimum is enforced against the router's own claimed output rather than decoded/simulated execute-time effects                                                                                                                   | Medium            | Low (~8%, post-mitigation)                                          | Mitigated | `scripts/aggregators/biatec.ts`, `composables/useSwap.ts`                                                                                                                                | `2026-08-04-7564250-fable-5.md` @ `7564250` (2026-08-04)        | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-046 | ARC-60 signing not scoped to the WalletConnect session's approved accounts — a session for account A can request a signature from account B                                                                                                                                                                              | Low               | Very Low (<2%, after fix)                                           | Closed    | `store/signer.ts`, `store/wc.ts`                                                                                                                                                         | `2026-08-04-7564250-fable-5.md` @ `7564250` (2026-08-04)        | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-047 | ARC-60 digest carries no additional protocol domain-separation tag                                                                                                                                                                                                                                                       | Informational     | Very Low (<2%)                                                      | Closed    | `scripts/encoding/arc60.ts`                                                                                                                                                              | `2026-08-04-7564250-fable-5.md` @ `7564250` (2026-08-04)        | `2026-08-22-071d4f6-github-copilot.md` @ `071d4f6` (2026-08-22) — closed as non-defect; implementation matches ARC-60's mandated digest                                                             |
| AW-2026-048 | ARC-60 AUTH accepts opaque/non-JSON data and permits signing when only base64 is shown; authenticator data and supplied HD path are not fully validated/displayed                                                                                                                                                        | Medium            | Medium (~12%)                                                       | Open      | `scripts/encoding/arc60.ts`, `store/wc.ts`, `components/ConnectSignDataRequestsTable.vue`                                                                                                | `2026-08-22-071d4f6-github-copilot.md` @ `071d4f6` (2026-08-22) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open, unchanged |
| AW-2026-049 | Liquid Auth signs a service-supplied challenge raw with the account key from an unvetted origin (hostile `liquid://` link can obtain a valid transaction signature) | High | Medium (~15%) | Mitigated | `store/signer.ts` (`signLiquidChallenge`), `scripts/encoding/arc60.ts`, `scripts/liquid/{webauthn,protocol}.ts`, `store/liquid.ts` | `2026-10-04-fdce6c2-sonnet-5-5.md` @ `fdce6c2` (2026-10-04) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated; the prefix check misses `MsigProgram` (AW-2026-127) |
| AW-2026-050 | Liquid peer identity/origin unauthenticated and self-declared; ARC-60 domain check circular for Liquid | Medium | Low (~8%) | Mitigated | `store/liquid.ts`, `shared/liquid.ts`, `scripts/encoding/arc60.ts` | `2026-10-04-fdce6c2-sonnet-5-5.md` @ `fdce6c2` (2026-10-04) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-051 | Transaction sign requests not scoped to session-approved accounts (Liquid confirmed; WalletConnect needs verification) | Medium | Low (~5%) | Mitigated | `store/liquid.ts`, `store/wc.ts`, `components/ConnectRequestsTable.vue`, `shared/decodeSignRequests.ts` | `2026-10-04-fdce6c2-sonnet-5-5.md` @ `fdce6c2` (2026-10-04) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated; confirmed on all four transports |
| AW-2026-052 | No size/count/rate bounds on unauthenticated Liquid peer input (CBOR decode, txns array, request queue) | Medium | Low (~5%) | Closed | `scripts/liquid/protocol.ts`, `shared/liquid.ts`, `store/liquid.ts` | `2026-10-04-fdce6c2-sonnet-5-5.md` @ `fdce6c2` (2026-10-04) | `2026-10-07-381ae2b-fable-5-1.md` @ `381ae2b` (2026-10-07) — Closed for Liquid (confirmed); WC v1 path uncapped (AW-2026-062); cbor-x default options |
| AW-2026-053 | Folks lend / fUSDC opt-in path skips genesis cross-check and fee cap | Medium | Low (~5%) | Mitigated | `components/FolksLendConvert.vue`, `components/FolksFAssetOptIn.vue`, `scripts/folksLend/transactions.ts`, `store/algod.ts` | `2026-10-04-fdce6c2-sonnet-5-5.md` @ `fdce6c2` (2026-10-04) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-054 | Asset opt-out `assetCloseTo` derived from node response and not shown to user | Medium | Low (~4%) | Closed | `store/algod.ts`, `scripts/assets/optOut.ts`, `pages/Account/Assets.vue` | `2026-10-04-fdce6c2-sonnet-5-5.md` @ `fdce6c2` (2026-10-04) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-055 | ARC-56 "trusted" verdict rests on unauthenticated node + registry inputs (compounds AW-2026-041) | Medium | Low (~8%) | Mitigated | `scripts/arc56/{risk,riskTxn,decode,registry}.ts`, `composables/useArc56Summaries.ts` | `2026-10-04-fdce6c2-sonnet-5-5.md` @ `fdce6c2` (2026-10-04) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated; the badge ignores plain transfers in the same request (AW-2026-126) |
| AW-2026-056 | Unpinned container images (`arc56-registry:latest`, `liquid-auth:develop`) and deploy hardening gaps (securityContext, NetworkPolicy, inline secrets in CI) | Low | Low (~4%) | Mitigated | `.github/workflows/*`, `k8s/deployment-liquid-auth-*.yaml`, `k8s/liquid-auth-secrets.sh` | `2026-10-04-fdce6c2-sonnet-5-5.md` @ `fdce6c2` (2026-10-04) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-057 | Liquid metadata/request-id/credential hygiene (remote icon fetch, uncapped metadata, id collisions, leftover credentials) | Low | Very Low (~2%) | Mitigated | `store/liquid.ts`, `scripts/liquid/sessions.ts`, `pages/Connect.vue` | `2026-10-04-fdce6c2-sonnet-5-5.md` @ `fdce6c2` (2026-10-04) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-058 | `/payWC` signing uses route account, not bound to `txn.sender` | Low | Very Low (<2%) | Closed | `pages/Sign.vue`, `scripts/wcNavigation.ts` | `2026-10-04-fdce6c2-sonnet-5-5.md` @ `fdce6c2` (2026-10-04) | `2026-10-07-381ae2b-fable-5-1.md` @ `381ae2b` (2026-10-07) — Closed, confirmed; mechanism is `Sign.vue` binding `payFrom` to `txn.sender` on /payWC (not `fatal`) |
| AW-2026-059 | Stale tab's `saveWallet` overwrites `privateAccounts` added in another tab (lost update can erase a freshly created account's key); Direct popup's /payWC detour also saves | High | Medium (~15%) | Mitigated | `store/wallet.ts` (`saveWallet`, `serializeWalletMergingSharedItems`, `lastActiveAccount`), `scripts/walletSharedItems.ts`, `pages/Sign.vue` | `2026-10-07-381ae2b-fable-5-1.md` @ `381ae2b` (2026-10-07) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — back to Mitigated: new accounts are kept, but a stale tab still overwrites an imported key with its watch-only entry (AW-2026-130) |
| AW-2026-060 | Password change silently reverted by any other unlocked tab (decrypt failure swallowed, wallet re-encrypted with the old password); WC v1 `wc` table never re-keyed | Medium | Medium (~12%) | Mitigated | `store/wallet.ts` (`changePassword`, `serializeWalletMergingSharedItems`), `scripts/encoding/walletCrypto.ts` | `2026-10-07-381ae2b-fable-5-1.md` @ `381ae2b` (2026-10-07) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-061 | `/new-wallet` while a wallet is unlocked clones all accounts (with secrets), the WC key store and the rs1-wrapped password into the new wallet record | Medium | Low (~5%) | Closed | `store/wallet.ts` (`createWallet`), `router/index.ts`, `components/NewWallet.vue` | `2026-10-07-381ae2b-fable-5-1.md` @ `381ae2b` (2026-10-07) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-062 | WalletConnect v1 path bypasses all shared request-admission guards (sender scope, caps) and auto-approves sessions without a prompt; flat-shape summary bug | Medium | Low (~4%) | Mitigated | `shared/wc.ts`, `pages/Connect.vue`, `store/wc.ts`, `store/wcClient.ts` | `2026-10-07-381ae2b-fable-5-1.md` @ `381ae2b` (2026-10-07) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-063 | dApp transactions over WalletConnect/Liquid are network-checked by `genesisID` string only (never `genesisHash`); missing `gen` gives no warning and a mismatch does not block signing (Direct checks the hash) | Medium | Low (~6%) | Mitigated | `components/ConnectRequestsTable.vue`, `pages/Sign.vue`, `store/signer.ts`, `shared/decodeSignRequests.ts` | `2026-10-07-381ae2b-fable-5-1.md` @ `381ae2b` (2026-10-07) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-064 | Group completeness never verified for dApp sign requests (no `computeGroupID` check; incomplete/mismatched groups accepted) on all three transports | Low | Low (~3%) | Closed | `shared/decodeSignRequests.ts`, `store/{wc,liquid,direct}.ts` | `2026-10-07-381ae2b-fable-5-1.md` @ `381ae2b` (2026-10-07) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-065 | `signer.signed` pre-populated with dApp-supplied pre-signed blobs (no signature check, shown as "Signed") and never cleared on logout | Low | Very Low (~2%) | Mitigated | `store/signer.ts`, `store/{wc,liquid,direct}.ts`, `store/wallet.ts` (`logout`) | `2026-10-07-381ae2b-fable-5-1.md` @ `381ae2b` (2026-10-07) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated; pre-signed parts from a swap API now also enter the cache |
| AW-2026-066 | Empty/weak passwords accepted on create and change; whole `WalletState` (incl. rs1-wrapped `pass`, `isOpen`, `time`) serialized into every encrypted blob | Low | Low (~3%) | Mitigated | `store/wallet.ts`, `components/NewWallet.vue`, `pages/Settings.vue` | `2026-10-07-381ae2b-fable-5-1.md` @ `381ae2b` (2026-10-07) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-067 | Biatec Direct residuals: custom node lets the dApp choose the network (warned); ARC-60 RP-ID collapses ports of one host; opener may navigate the popup (reload locks); anti-framing header-less on Pages/Vercel; grant `lastUsedAt` never updated | Informational | Very Low (<2%) | Open | `scripts/direct/protocol.ts`, `scripts/encoding/arc60Domain.ts`, `shared/direct.ts`, `docker/default.conf` | `2026-10-07-381ae2b-fable-5-1.md` @ `381ae2b` (2026-10-07) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open, unchanged |
| AW-2026-068 | Direct grant no longer bound to the network it was made on (stored `genesisHash` never read); sign_data without `genesisHash` shows no network | Medium | Low (~6%) | Closed | `store/direct.ts`, `scripts/direct/sessions.ts`, `docs/DIRECT.md` | `2026-10-10-604098a-sonnet-5-5.md` @ `604098a` (2026-10-10) | `2026-10-10-604098a-sonnet-5-5.md` @ `604098a` (2026-10-10) — remediation `fix/audit-2026-10-10`: grant vs request network compared (`describeNetworkChange`), warning in popup, E2E |
| AW-2026-069 | Reduced review fidelity for Direct requests on a foreign network (no ARC-56 decoding, simulation, asset names; raw "units") | Low | Low (~3%) | Mitigated | `components/ConnectRequestsTable.vue` | `2026-10-10-604098a-sonnet-5-5.md` @ `604098a` (2026-10-10) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-070 | Direct popup self-resizes for any opener before origin verification; duplicate hard-coded genesis-hash table (`KNOWN_NETWORKS`) | Informational | Very Low (<2%) | Closed | `pages/Direct.vue`, `scripts/direct/{windowSize,networks}.ts` | `2026-10-10-604098a-sonnet-5-5.md` @ `604098a` (2026-10-10) | `2026-10-10-604098a-sonnet-5-5.md` @ `604098a` (2026-10-10) — remediation `fix/audit-2026-10-10`: resize deferred until origin verified (`Direct.vue`) |
| AW-2026-071 | Direct now signs contract create/update/delete; the review identifies code only by hash/program address (update now compared with the deployed program, node-reported) | Medium | Low (~5%, post-mitigation) | Mitigated | `scripts/direct/{protocol,appCall}.ts`, `components/{DirectAppCard,ConnectRequestsTable}.vue` | `2026-10-11-81f2044-sonnet-5-5.md` @ `81f2044` (2026-10-11) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-072 | Direct sends a fully signed request to the site automatically after returning from the multisig signing page (guarded: explicit Return click, txId match, 15 s) | Informational | Very Low (<2%) | Accepted | `components/ConnectRequestsTable.vue`, `pages/Sign.vue`, `store/direct.ts` | `2026-10-11-81f2044-sonnet-5-5.md` @ `81f2044` (2026-10-11) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Accepted, unchanged |
| AW-2026-073 | Cross-tab account merge: saving tab's copy wins for shared accounts; deleted accounts resurrect when the persisted list is empty | Low | Very Low (~2%) | Accepted | `scripts/walletPersist.ts` (`mergePrivateAccounts`), `store/wallet.ts` | `2026-10-11-81f2044-sonnet-5-5.md` @ `81f2044` (2026-10-11) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Accepted; the rationale (key fields fixed at creation) does not hold for a watch-only entry upgraded in place, see AW-2026-130 |
| AW-2026-074 | The "had a wallet" flag cookie (`awallet_had_wallet`) is origin-wide, script-readable and sent to the server; spoofable/clearable by other script on the host, so the lost-wallet notice can be false or suppressed | Low | Very Low (~2%) | Open | `scripts/storagePersistence.ts`, `store/wallet.ts` (`markWalletUsed`, `destroyWallet`), `components/{Login,NewWallet}.vue` | `2026-10-17-0720e12-sonnet-5-5.md` @ `0720e12` (2026-10-17) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open, unchanged |
| AW-2026-075 | Swap balance refresh (30 s poll, post-swap settle) rests on the configured indexer; `executeAndRefresh` guarded only by disabled buttons, not an early return | Informational | Very Low (<2%) | Open | `composables/useSwap.ts`, `pages/Swap.vue`, `scripts/swap/refreshBalance.ts` | `2026-10-17-0720e12-sonnet-5-5.md` @ `0720e12` (2026-10-17) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open, unchanged |
| AW-2026-076 | Unvalidated URL-supplied `:href` (`origcode`, `settings.cancel`), auto-submitted `<form :action="settings.success">`, and `setHosts` mutation on public `/gateway` page | Medium | Low (~6%) | Closed | `pages/Merchant.vue`, `shared/algorand-protocol-parse.ts` | `2026-10-22-a5217ae-copilot.md` @ `a5217ae` (2026-10-22) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-077 | `SignAll.vue` omits network genesis verification and Falcon-1024 fee estimation; `ScheduledPaymentDetail.vue` passes a typo key (`{ txx }`) to `signer/toSign` | Medium | Low (~5%) | Closed | `pages/SignAll.vue`, `pages/Account/ScheduledPayments.vue`, `pages/Account/ScheduledPaymentDetail.vue` | `2026-10-22-a5217ae-copilot.md` @ `a5217ae` (2026-10-22) | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) — Closed, confirmed: `findGenesisMismatch` blocks Sign/Sign all/Send on /signAll, Falcon fee warning, `{ tx }` typo fixed, locale keys resolve |
| AW-2026-078 | `wallet/importWallet` accepts arbitrary strings into IndexedDB without validating ciphertext format/size or logging out an already-unlocked wallet | Low | Low (~3%) | Closed | `store/wallet.ts` (`importWallet`), `pages/Wallet/ImportWallet.vue`, `pages/Settings.vue` | `2026-10-22-a5217ae-copilot.md` @ `a5217ae` (2026-10-22) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-079 | `wallet/deleteAccount` matches by `name && addr` without checking `index === -1`, so `splice(-1, 1)` deletes the last account in `privateAccounts` on a name mismatch | Low | Very Low (~2%) | Closed | `store/wallet.ts` (`deleteAccount`), `pages/AccountOverview.vue` | `2026-10-22-a5217ae-copilot.md` @ `a5217ae` (2026-10-22) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-080 | HD account "create" mode displays and confirms one 24-word mnemonic but stores a different, freshly generated one; `backedUp: true` silences the not-backed-up warning (present since `332ace9`, 2026-07-01) | High (Critical impact) | Medium (~20%, triggered by normal use + device/record loss) | Closed | `pages/NewAccount/HdWallet.vue` (`createAccount`), `store/wallet.ts` (`addHdWalletAccount`) | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-081 | WalletConnect v1/v2 and Liquid accept and sign `acfg` / `afrz` / `keyreg` (and `stpf`/`hb`) with none of their type-specific fields displayed (manager/reserve/freeze/clawback handover, asset destroy, freeze target, `nonParticipation`); only Direct refuses these kinds | High | Medium (~12%) | Mitigated | `store/wc.ts`, `store/liquid.ts`, `shared/wc.ts`, `components/ConnectRequestsTable.vue` | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated; the `signers: []` hole is closed; details not visible before a collapsed "Sign all" (AW-2026-126) |
| AW-2026-082 | Application create/update over WC/Liquid shows no program fingerprint (DirectAppCard renders only in the Direct popup); `lease`, `foreignApps`, schemas, `extraPages` displayed on no transport | Medium | Low (~6%) | Mitigated | `components/ConnectRequestsTable.vue`, `components/DirectAppCard.vue` | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated; `access`/`rejectVersion` shown; reveal-first on Direct only (AW-2026-126) |
| AW-2026-083 | `fee=` payment-link parameter read as whole ALGO by Pay/Sign but emitted as microalgos by the wallet's own gateway (1000× flat fee); URI-supplied flat fee not capped (`feeExceedsMax` keys off simulated fee only) | Medium | Low (~8%) | Closed | `shared/algorand-protocol-parse.ts`, `pages/Pay.vue`, `pages/Sign.vue`, `store/algod.ts`, `pages/PaymentGateway.vue` | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-10-28-f8a74a0-fable-5-1.md` @ `f8a74a0` (2026-10-28) — remediation confirmed; `fees.ts:143-154` on Pay/Sign/Merchant/PaymentGateway; dead QR handler in `Sign.vue:1765-1779` noted in AW-2026-111 |
| AW-2026-084 | Merchant `/gateway` `isPaid` matches any transaction touching the payee with the note prefix (no amount, asset, receiver-role or recency check) and auto-POSTs `txId` to the merchant | Medium | Low (~10%) | Mitigated | `pages/Merchant.vue` | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated; time floor confirmed |
| AW-2026-085 | Scheduled-payment transactions from `api-scheduler.biatec.io` enter `/sign` and `/signAll` without structural validation (no app-id allow-list, fee bound; extra returned transactions silently dropped) | Medium | Low (~5%) | Mitigated | `pages/Account/ScheduledPayments.vue`, `pages/Account/ScheduledPaymentDetail.vue`, `pages/SignAll.vue` | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-086 | Node genesis-hash cross-check inactive until the remote genesis list is fetched (startup restore path never loads it); `KNOWN_NETWORKS` not consulted; list and host come from one origin | Low–Medium | Low (~4%) | Closed | `store/algod.ts` (`assertParamsMatchNetwork`), `store/config.ts`, `store/publicData.ts` | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-087 | ARC-14 realm dictated by the remote participation/2FA host; tokens cached by realm only, not host+realm (cross-service replay; relying-service behaviour needs verification) | Low | Very Low (~2%) | Mitigated | `store/arc14.ts`, `store/participation.ts`, `store/fa2.ts` | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated; realm still cached by provider id only |
| AW-2026-088 | `signBySk`/`wallet/getSK` resolve the rekey chain against the UI network, not the transaction's network (wrong-key signature via Direct/pasted txs); resolved signing key for rekeyed accounts never displayed | Low | Very Low (~2%) | Closed | `store/signer.ts`, `store/wallet.ts` (`getSK`) | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-089 | Re-importing an existing ed25519 mnemonic or HD root creates a duplicate account entry; `removeAccountByAddr` removes only the first copy | Low | Low (~3%) | Closed | `store/wallet.ts` (`addPrivateAccount`, `addHdWalletAccount`), `scripts/walletPersist.ts` | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-090 | Asset decimals/name/unit from the configured indexer cached in localStorage without TTL and used for both amount entry and review scaling; `Asset-custom-<id>` key shared across custom networks | Low | Low (~3%) | Mitigated | `store/indexer.ts`, `pages/Pay.vue`, `pages/Sign.vue` | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-091 | gh-pages deploy job has no `permissions:` block and uses a third-party action on a mutable 2021 tag; no action pinned by SHA | Low | Low (~3%) | Mitigated | `.github/workflows/gh-pages.yml` | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated; the job runs dependency code with a write token (AW-2026-136) |
| AW-2026-092 | Supply-chain policy gaps: no `minimumReleaseAge` (exclude list is a no-op), no Dependabot, `packageManager` 11.10.0 vs lockfile 12.4.2, unused `page`, four WalletConnect stacks incl. third-party fork `universal-provider-with-algorand@2.14` | Low | Low (~4%) | Mitigated | `pnpm-workspace.yaml`, `package.json`, `pnpm-lock.yaml`, `.github/` | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-093 | Docker: unpinned `node:26` / `nginx-unprivileged:latest`, debugging tools installed as root into the production image; nginx lacks nosniff / Referrer-Policy / Permissions-Policy / COOP | Low | Low (~3%) | Mitigated | `docker/Dockerfile`, `docker/default.conf` | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-094 | `/config.json` (runtime ConfigMap that can set node hosts/tokens) is precached by the service worker; `autoUpdate` wipes caches without prompt or reload | Low | Very Low (~2%) | Mitigated | `vite.config.ts`, `src/registerServiceWorker.ts`, `store/config.ts`, `k8s/deployment-main.yaml` | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, unchanged |
| AW-2026-095 | ARC-56 owner link `:href` bound to registry JSON `url` without scheme validation (registry compromise → click-XSS in the signing review) | Low | Very Low (~2%) | Closed | `components/Arc56OwnerLinks.vue`, `scripts/arc56/registry.ts` | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-096 | WC transaction requests not attributed to a peer/session in the request table; ARC-0001 `signers: []` not honoured at signing (positions offered and returned signed) | Low | Very Low (~2%) | Mitigated | `components/ConnectRequestsTable.vue`, `shared/decodeSignRequests.ts`, `scripts/liquid/guards.ts` | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated; v2 and Liquid attributed, v1 always unknown |
| AW-2026-097 | Liquid residuals: `hello` replayable at any time (rewrites `session.peer` incl. URL after a sign_data request is queued), request `id` not type-validated, service `user.wallet` mismatch only logged | Informational | Very Low (<2%) | Closed | `store/liquid.ts`, `scripts/liquid/protocol.ts` | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-098 | Biatec Scan price lookup silently signs an ARC-14 token with the first `sk` account on every Assets view (links signer and viewed account to the API) | Informational | Very Low (<2%) | Closed | `scripts/biatecScan.ts`, `pages/Account/Assets.vue` | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-099 | Hygiene residuals: passwords retained in Settings/EmailPassword component state; imported AWEv1 iteration count never upgraded to 600k; Shamir `min > count` unchecked; vanity worker prolongs session indefinitely; PaymentGateway builder scales amount by 10^6 for all assets and validates the wrong field; Merchant double-divides when `decimals` present; secrets interpolated into workflow `run:`; multi-account tools pass `{addr, sk}` where an address is expected (non-functional) | Informational | Very Low (<2%) | Mitigated | `pages/Settings.vue`, `scripts/encoding/walletCrypto.ts`, `pages/Account/Export.vue`, `pages/NewAccount/Vanity.vue`, `pages/PaymentGateway.vue`, `pages/Merchant.vue`, `.github/workflows/awallet-*.yml`, `components/tools/*.vue` | `2026-10-28-8001781-fable-5-1.md` @ `8001781` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, confirmed |
| AW-2026-100 | `/sign` review never shows the `rekeyTo` of the transaction it signs: rekey row bound to the page's own form state, multisig row reads the nonexistent algosdk-v3 field `reKeyTo`; the wallet's own rekey flow and URL-delivered transactions are confirmed without the rekey target or warning | Medium | Low (2-10%) | Closed | `pages/Sign.vue`, `pages/Pay.vue` | `2026-10-28-f8a74a0-fable-5-1.md` @ `f8a74a0` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-101 | ARC-14 "Authenticate" shortcut ignores `fee` (zero-amount self-payment with `#ARC14` note is relabelled, excluded from simulation and auto-returned after one click); no dApp transport caps fees, so a dApp can burn the account's spendable balance as fee | Medium | Low (2-10%) | Closed | `scripts/encoding/arc14.ts`, `components/ConnectRequestsTable.vue`, `store/{wc,liquid,direct}.ts`, `shared/wc.ts`, `scripts/liquid/guards.ts` | `2026-10-28-f8a74a0-fable-5-1.md` @ `f8a74a0` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-102 | Payment-link `network=` parameter switches and persists the wallet network without confirmation; an unknown value (e.g. `custom`) keeps the previous network's hosts while disabling every genesis cross-check (`assertParamsMatchNetwork`, `checkTxGenesis`, `findGenesisMismatch`) | Medium | Low (2-10%) | Closed | `pages/Pay.vue`, `pages/Sign.vue`, `store/config.ts`, `store/algod.ts`, `scripts/dappRequestChecks.ts` | `2026-10-28-f8a74a0-fable-5-1.md` @ `f8a74a0` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-103 | Footer renders the translated `footer.text` template into `v-html`; `check-locales` HTML guard needs a complete `<tag ...>` in one value and is bypassed by an unclosed tag or vue-i18n `{'<'}` literals (residual of Closed AW-2026-036/-037) | Low | Very Low (<2%) | Closed | `components/Footer.vue`, `scripts/check-locales.ts`, `locales/*.json` | `2026-10-28-f8a74a0-fable-5-1.md` @ `f8a74a0` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-104 | `signer.signed` cache keyed by txID is global across WC v1/v2/Liquid sessions and cleared only on logout/network switch, so a signed-then-rejected request re-appears as "Signed" with "Send back" enabled | Low | Low (2-10%) | Closed | `store/signer.ts`, `components/ConnectRequestsTable.vue` | `2026-10-28-f8a74a0-fable-5-1.md` @ `f8a74a0` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed; reject and answer paths confirmed, wallet-side disconnect tracked in AW-2026-133 |
| AW-2026-105 | Key-registration `voteKey`/`selectionKey`/`stateProofKey`/`voteKeyDilution` are signed but never displayed (residual of AW-2026-081) | Low | Low (2-10%) | Closed | `scripts/txDetails.ts`, `components/ConnectRequestsTable.vue` | `2026-10-28-f8a74a0-fable-5-1.md` @ `f8a74a0` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-106 | In-memory indexer asset cache (`state.assets`) is looked up by id without `env`, so after an in-session network switch a colliding asset id returns the previous chain's decimals/name/unit for amount entry and review (sibling of AW-2026-090) | Low | Very Low (<2%) | Closed | `store/indexer.ts`, `pages/{Pay,Sign,SignAll}.vue` | `2026-10-28-f8a74a0-fable-5-1.md` @ `f8a74a0` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-107 | `estimateRequiredFee` fetches suggested params without `assertParamsMatchNetwork` and `signAndSend` raises the fee after the click; a malicious node can force the 0.1 ALGO auto-fee ceiling on every self-built transaction | Low | Very Low (<2%) | Mitigated | `store/algod.ts`, `pages/Sign.vue` | `2026-10-28-f8a74a0-fable-5-1.md` @ `f8a74a0` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, confirmed |
| AW-2026-108 | `destroyWallet` deletes every key after a browser `confirm()` only, no password re-entry | Low | Low (2-10%) | Closed | `store/wallet.ts`, `pages/Settings.vue` | `2026-10-28-f8a74a0-fable-5-1.md` @ `f8a74a0` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-109 | Mnemonic (and ARC-14 token) copied to the system clipboard with no auto-clear | Low | Low (2-10%) | Mitigated | `pages/Account/Export.vue`, `pages/Arc14.vue` | `2026-10-28-f8a74a0-fable-5-1.md` @ `f8a74a0` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated, confirmed |
| AW-2026-110 | Scheduler response guard is type-agnostic (acfg/afrz/keyreg/appl update-delete pass) and the deploy `appl` is reviewed on `/sign` with only the type label (residual of AW-2026-085) | Low | Very Low (<2%) | Mitigated | `scripts/scheduledPaymentTxns.ts`, `pages/Account/ScheduledPayments.vue`, `pages/Sign.vue` | `2026-10-28-f8a74a0-fable-5-1.md` @ `f8a74a0` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated; content of the application call not shown on `/sign` (AW-2026-125) |
| AW-2026-111 | Hygiene residuals: Pay QR amount unit mismatch; dead uncapped-fee QR handler in Sign.vue; ARC-60/Liquid `getSK` without `env` and single-hop rekey for non-sk signers; ed25519/vanity backup challenge always word 1 with unconditional redirect; Pay prefill reads algosdk-v2 field names; dev-mode export shows WC session key/ARC-76 email; dApp pre-signed blobs returned as `null` on v2/Liquid/Direct; WC peer metadata unsanitised and verify verdict not stored; ARC-60 domain mismatch only surfaced after the click; `unit-tests.yml` without `permissions:`; `/gateway` without `network` polls the viewer's indexer; pnpm 11.10.0 vs lockfile 12.4.2, no `.npmrc`; navbar external links without `rel`; dead `minimumReleaseAgeExclude` entry | Informational | Very Low (<2%) | Open | see report | `2026-10-28-f8a74a0-fable-5-1.md` @ `f8a74a0` (2026-10-28) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open; also fixed: QR amount unit, dead Sign.vue QR handler, ed25519 word challenge; the other residuals remain |
| AW-2026-112 | Multisig review on `/sign` shows no amount, asset, asset-transfer receiver or application id (rows read `amount`/`name`/`tag`, which algosdk v3 does not have); a co-signer approves a transfer whose size is not displayed (since PR #134, 2026-01-04) | High | Medium (~12%) | Mitigated | `pages/Sign.vue`, `pages/Pay.vue` (`loadMultisig`) | `2026-11-12-2073168-fable-5-2.md` @ `2073168` (2026-11-12) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — back to Mitigated: fixed for `pay`/`axfer`; contents of application calls are not shown (AW-2026-125) |
| AW-2026-113 | `/sign` and `/payWC` label every key registration "unregister from the participation" (reads nonexistent `txn.voteFirst`) and show no type-specific fields for `keyreg`/`acfg`/`afrz`; `/payWC` is the only signing screen for dApp requests of multisig senders | Medium | Low (~6%) | Closed | `pages/Sign.vue`, `components/ConnectRequestsTable.vue`, `pages/AccountOverview.vue` | `2026-11-12-2073168-fable-5-2.md` @ `2073168` (2026-11-12) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-114 | ARC-56 registry container served on the wallet's own origin (`/arc56-registry/*`) from a floating `:latest` image re-pulled on every deploy; an active document served there runs as the wallet (image content/headers need verification) | Medium | Low (~5%) | Accepted | `k8s/deployment-{main,stable,stable-biatec}.yaml`, `.github/workflows/awallet-*.yml`, `scripts/arc56/registry.ts` | `2026-11-12-2073168-fable-5-2.md` @ `2073168` (2026-11-12) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Accepted, unchanged |
| AW-2026-115 | dApp fee ceiling and type allow-list skipped for `signers: []` entries, which the wallet still signs and returns (bypass of the AW-2026-101 fix; confirmed by probe) | Low | Low (~4%) | Closed | `scripts/liquid/guards.ts`, `components/ConnectRequestsTable.vue`, `playwright/unit/liquidGuards.spec.ts` | `2026-11-12-2073168-fable-5-2.md` @ `2073168` (2026-11-12) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-116 | Cached signatures survive a failed answer, `session_delete` and transport disconnects (residual of AW-2026-104) | Low | Low (~3%) | Mitigated | `components/ConnectRequestsTable.vue`, `store/{wc,liquid}.ts`, `shared/wc.ts` | `2026-11-12-2073168-fable-5-2.md` @ `2073168` (2026-11-12) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — back to Mitigated: a disconnect started in the wallet and enabling WC v1 keep cached signatures (AW-2026-133) |
| AW-2026-117 | Asset transfers labelled with the native token (or nothing) and wrong scale when asset metadata is missing; asset id from the transaction not shown on `/sign`/`/signAll` (dead `asset` column) | Low | Low (~4%) | Closed | `components/ConnectRequestsTable.vue`, `main.ts` (`formatCurrency`), `pages/{Sign,SignAll}.vue`, `store/indexer.ts` | `2026-11-12-2073168-fable-5-2.md` @ `2073168` (2026-11-12) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-118 | Deleting the last account is never persisted (`saveWallet` refuses an empty list, result ignored); the key returns on the next unlock | Low | Low (~4%) | Closed | `store/wallet.ts` (`deleteAccount`, `saveWallet`), `pages/AccountOverview.vue` | `2026-11-12-2073168-fable-5-2.md` @ `2073168` (2026-11-12) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-119 | Account deletion needs no password or backup check; deleting an HD root orphans derived accounts; destroying a wallet leaves other tabs unlocked and their saves silently dropped | Low | Low (~4%) | Mitigated | `store/wallet.ts`, `components/account/AccountOverviewHeader.vue`, `pages/AccountOverview.vue` | `2026-11-12-2073168-fable-5-2.md` @ `2073168` (2026-11-12) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated; the password check is skipped for basic accounts after a reopen (AW-2026-129); other tabs not logged out on destroy |
| AW-2026-120 | Pay QR scanner ignores `network=` (own parser, no `applyLinkNetwork`); residual of AW-2026-102 | Low | Low (~3%) | Closed | `pages/Pay.vue` | `2026-11-12-2073168-fable-5-2.md` @ `2073168` (2026-11-12) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-121 | `/gateway` link can be crafted "already paid" (no time floor, zero minimum) and auto-POSTs the browser to any https origin | Low | Low (~4%) | Mitigated | `pages/Merchant.vue`, `scripts/merchantGateway.ts` | `2026-11-12-2073168-fable-5-2.md` @ `2073168` (2026-11-12) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated; time floor and host display confirmed, auto-forward remains |
| AW-2026-122 | Application-call `access` list and `rejectVersion` are signed but never displayed; Direct does not refuse them | Low | Very Low (~2%) | Closed | `components/ConnectRequestsTable.vue`, `scripts/direct/protocol.ts`, `scripts/arc56/decode.ts` | `2026-11-12-2073168-fable-5-2.md` @ `2073168` (2026-11-12) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Closed, confirmed in source |
| AW-2026-123 | Node-parameter checks missing where generated clients build the transaction (ARC-200, scheduler); aggregator transactions not genesis-checked before raw-key signing | Low | Very Low (~2%) | Mitigated | `pages/Pay.vue`, `pages/Arc200/OptIn.vue`, `pages/Account/ScheduledPaymentDetail.vue`, `scripts/aggregators/validate.ts` | `2026-11-12-2073168-fable-5-2.md` @ `2073168` (2026-11-12) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated; confirmed, fee check probed in the generated clients |
| AW-2026-124 | Hygiene residuals: locale HTML guard bypassable by literal interpolation (no sink today); JSON viewer makes a long note a clickable link in the signing review; link/QR-supplied recipient remembered as default; WC v2 approval grants `lastActiveAccount`; Ledger slot, Shamir below-threshold, transitive `getSK`, editable generated mnemonic; dead retry branch in `useLinkNetwork`; testnet preset host; ARC-200 float amounts; footer interval; wallet image by mutable tag; committed Deflex key; stale CircleCI config | Informational | Very Low (<2%) | Mitigated | see report | `2026-11-12-2073168-fable-5-2.md` @ `2073168` (2026-11-12) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Mitigated; fixes confirmed, listed residuals remain |
| AW-2026-125 | `/sign` shows an application call only as app id and on-complete: arguments, accounts, assets, boxes, program hashes and group are not shown, so a multisig co-signer approves an ARC-200 transfer or app update unseen (residual of AW-2026-112/-113) | High | Medium (~10%) | Mitigated | `components/TxReviewDetails.vue`, `scripts/txReview.ts`, `pages/Sign.vue` | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open at the audit; fixed afterwards on `fix/audit-2026-12-24`: arguments, references, program details and group are shown on `/sign` and `/signAll`. To be confirmed by the next audit |
| AW-2026-126 | "Sign all" for WC v1/v2 and Liquid signs from a collapsed row without amount, asset or receiver, possibly next to a "trusted" badge; same on the sign-data table; `/signAll` rows lack the receiver | Medium | Medium (~12%) | Mitigated | `components/{ConnectRequestsTable,ConnectSignDataRequestsTable}.vue`, `scripts/arc56/{risk,riskTxn}.ts`, `pages/SignAll.vue` | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open at the audit; fixed afterwards on `fix/audit-2026-12-24`: amount, asset and receiver are in the row on every transport; no "Sign all" for sign-data; a transfer to a third party caps the "trusted" badge. To be confirmed by the next audit |
| AW-2026-127 | Liquid Auth challenge guard misses the `MsigProgram` prefix: a hostile challenge can be a valid multisig LogicSig delegation (residual of AW-2026-049) | Medium | Low (~3%) | Mitigated | `scripts/liquid/guards.ts`, `store/signer.ts` (`signLiquidChallenge`) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open at the audit; fixed afterwards on `fix/audit-2026-12-24`: `MsigProgram` refused and the length limit lowered to 42 bytes. To be confirmed by the next audit |
| AW-2026-128 | Mnemonic and Shamir export of `sk` accounts fail after the wallet was locked and reopened (`sk` is not restored to a `Uint8Array`; since PR #134, 2026-01-04) | Medium | Medium (~20%, a lost key without a backup) | Mitigated | `store/wallet.ts` (`setPrivateAccounts`), `scripts/walletPersist.ts`, `pages/Account/Export.vue` | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open at the audit; fixed afterwards on `fix/audit-2026-12-24`: key bytes restored when the wallet opens. To be confirmed by the next audit |
| AW-2026-129 | Deleting an `sk` account after a reopen skips the password check (same root cause as AW-2026-128; partial regression of AW-2026-119) | Low | Low (~4%) | Mitigated | `scripts/walletPersist.ts` (`accountHoldsSecret`), `store/wallet.ts`, `components/account/AccountOverviewHeader.vue` | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open at the audit; fixed afterwards on `fix/audit-2026-12-24`: both stored forms of a key count as a secret. To be confirmed by the next audit |
| AW-2026-130 | A stale tab overwrites an imported key with its old watch-only entry (residual of AW-2026-059) | Low | Low (~3%) | Mitigated | `scripts/walletPersist.ts` (`mergePrivateAccounts`), `store/wallet.ts` (`pushNewAccount`) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open at the audit; fixed afterwards on `fix/audit-2026-12-24`: a watch-only copy never replaces an account that can sign. To be confirmed by the next audit |
| AW-2026-131 | Logout during a running `saveWallet` puts the decrypted accounts back into the locked state | Low | Very Low (<2%) | Mitigated | `store/wallet.ts` (`logout`, `saveWallet`, `applyAccountMerge`) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open at the audit; fixed afterwards on `fix/audit-2026-12-24`: a save belongs to the wallet session that started it. To be confirmed by the next audit |
| AW-2026-132 | The previous WalletKit instance can reconnect after logout and act on the wallet opened next (needs runtime verification) | Low | Very Low (<2%) | Mitigated | `store/wc.ts` (`reset`), `shared/WCKeyValueStore.ts` | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open at the audit; fixed afterwards on `fix/audit-2026-12-24`: clients are closed for good and their storage detached; checked with a simulated core, not against a live relay. To be confirmed by the next audit |
| AW-2026-133 | Cached signatures survive a WC v2 disconnect started in the wallet, request expiry and enabling WC v1 (residual of AW-2026-104/-116) | Low | Low (~2%) | Mitigated | `store/wc.ts`, `shared/wc.ts` | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open at the audit; fixed afterwards on `fix/audit-2026-12-24`: requests and signatures are dropped on disconnect, delete and expiry; enabling v1 keeps v2 requests. To be confirmed by the next audit |
| AW-2026-134 | Switching network keeps the previous node's API token (and participation host) and sends it to the new host | Low | Low (~3%) | Mitigated | `store/config.ts` (`setHosts`, `setEnv`) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open at the audit; fixed afterwards on `fix/audit-2026-12-24`: hosts and tokens are replaced together. To be confirmed by the next audit |
| AW-2026-135 | Node-supplied validity window not checked: a payment signed for a far-future round looks failed and can be broadcast later (residual of AW-2026-005) | Low | Very Low (<2%) | Mitigated | `store/algod.ts` (`assertParamsMatchNetwork`), `pages/Sign.vue` | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open at the audit; fixed afterwards on `fix/audit-2026-12-24`: window length checked, first round compared with the indexer (skipped when the indexer cannot be asked or the network is custom). To be confirmed by the next audit |
| AW-2026-136 | gh-pages job runs install, build and tests with a persisted `contents: write` token (residual of AW-2026-091) | Low | Very Low (<2%) | Mitigated | `.github/workflows/gh-pages.yml` | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open at the audit; fixed afterwards on `fix/audit-2026-12-24`: read-only build job, separate deploy job; first run on `master` still to be observed. To be confirmed by the next audit |
| AW-2026-137 | Hygiene residuals: exported mnemonic stays rendered across lock/unlock; vanity search blocks auto-lock; multisig input drops lines and accepts duplicates; WC v1 attribution and metadata; `destroyWallet` leaves v1 connectors; pre-signed fee exemption; ARC-60 `getSK` env; QR asset amount reset; stored scheduler action; codegen advisory | Informational | Very Low (<2%) | Mitigated | see report | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Open at the audit; fixed afterwards on `fix/audit-2026-12-24`: all items fixed except the codegen advisory: no patched release exists, so the script now reads a local, reviewed description. To be confirmed by the next audit |
| AW-2026-029 | Password sharing / weak or reused user passwords                                                                                                                                                                                                                                                                         | Critical (impact) | Medium (~20%)                                                       | Accepted  | User behavior — no code surface; `store/wallet.ts` KDF is the only mitigating lever                                                                                                      | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)        | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Accepted; rationale still holds |
| AW-2026-030 | Shared/unattended device or stolen device with an unlocked or persistently-decrypted session                                                                                                                                                                                                                             | High (impact)     | Medium (~15%)                                                       | Accepted  | User behavior + `store/wallet.ts` (no auto-lock, see AW-2026-012 for the one in-scope lever)                                                                                             | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)        | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Accepted; rationale still holds |
| AW-2026-031 | Phishing of the wallet's own UI (fake AWallet site/app, fake update, fake support)                                                                                                                                                                                                                                       | Critical (impact) | High (~40%)                                                         | Accepted  | Outside the app itself — domain/app-store/distribution integrity, user vigilance                                                                                                         | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)        | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Accepted; rationale still holds |
| AW-2026-032 | Social engineering to get the user to voluntarily export/paste their mnemonic, sk, or password (fake support, fake dApp, fake "verify your wallet")                                                                                                                                                                      | Critical (impact) | High (~40%)                                                         | Accepted  | User behavior — `pages/Account/Export.vue` UI copy is the only in-scope lever                                                                                                            | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)        | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Accepted; rationale still holds |
| AW-2026-033 | Compromise of the user's own device (malware, keylogger, malicious browser extension, OS-level compromise)                                                                                                                                                                                                               | Critical (impact) | Medium (~25%)                                                       | Accepted  | Outside the app — OS/browser trust boundary; app cannot defend against a compromised execution environment                                                                               | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)        | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Accepted; rationale still holds |
| AW-2026-034 | User loses/forgets their password or mnemonic backup with no recovery mechanism (by design, non-custodial)                                                                                                                                                                                                               | High (impact)     | Medium (~20%)                                                       | Accepted  | Inherent to non-custodial design — not a vulnerability, a property of the trust model                                                                                                    | `2026-07-09-ebe2059-fable-5.md` @ `ebe2059` (2026-07-09)        | `2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0` (2026-12-24) — Accepted; rationale still holds; exports of basic accounts fail after a reopen (AW-2026-128), which weakens the backup advice |

<!--
Row template to copy when adding a new risk:

| AW-YYYY-NNN | <short title> | <Critical/High/Medium/Low/Informational> | <Very Low/Low/Medium/High/Very High (~X%)> | <Open/Mitigated/Closed/Accepted> | <file/module> | `<report>` @ `<commit short>` (YYYY-MM-DD) | `<report>` @ `<commit short>` (YYYY-MM-DD) |

Each row should link (below the table, or in the linked report) to:
- A one-paragraph rationale for the probability estimate, not just the label.
- The specific finding ID's full writeup in its originating audits/reports/*.md file.
-->

## Accepted risks outside the wallet's control (AW-2026-029 .. -034)

AWallet is a non-custodial client with no backend (see `ai-audit-instructions.md`
§1); by design there is no code-level control over what happens on the user's own
device, in the user's own head, or on domains/channels AWallet doesn't operate.
The audit process (§0 item 4 / §2 item 6) still requires these to be recorded
rather than silently excluded, since they are the dominant _real-world_ cause of
wallet fund loss industry-wide — a professional audit that only lists in-scope
code bugs and says nothing about them would understate the actual risk picture a
stakeholder needs to see. They are logged with Status `Accepted`: acknowledged,
not fixable by a code change, tracked so the app's _UI-level_ mitigations (warning
copy, confirmation friction, education) can be evaluated against them over time.

- **AW-2026-029 (password sharing / weak or reused passwords):** the wallet
  cannot prevent a user from choosing a weak password or disclosing it. In-scope
  lever: the KDF strength (AW-2026-002, fixed) sets the floor for how much a weak
  password actually protects; consider a password-strength meter/minimum on
  wallet creation as a further UI-level mitigation.
- **AW-2026-030 (shared/unattended/stolen device):** no code control over
  physical device custody. In-scope lever: AW-2026-012 (no auto-lock) is the one
  concrete, still-open code-level mitigation that reduces this risk's window.
- **AW-2026-031 (phishing of the wallet's own identity — fake site, fake app,
  fake update):** outside the running application's own code; depends on domain/
  app-store/build-distribution integrity (outside this repo) and user vigilance.
  Note for future audits: this is _distinct_ from AW-2026-008 (in-scope — a
  malicious _DApp_ impersonating a trusted DApp _to_ AWallet), which is a code
  surface AWallet does control and has already mitigated.
- **AW-2026-032 (social engineering to voluntarily export secrets):** e.g. fake
  support asking a user to paste their mnemonic, a fake "wallet verification"
  flow. In-scope lever: `Export.vue`'s password-gate and its labeling
  (AW-2026-020, fixed) are the app's only real friction point here; the wallet
  cannot distinguish a legitimate self-export from a coerced one.
- **AW-2026-033 (device/OS/browser compromise — malware, keylogger, malicious
  extension):** a compromised execution environment can read anything the page
  can read, including decrypted key material while the wallet is unlocked
  (compounds with AW-2026-012/-026/-027). No in-browser JS application can fully
  defend against this; it's the trust boundary the whole client-side model sits
  on top of.
- **AW-2026-034 (lost password / lost mnemonic backup, no recovery):** this is
  not a bug — it is the direct, intended consequence of "non-custodial, no
  backend, all key material stays local" (`ai-audit-instructions.md` §1). Logged
  here because it is a real, common cause of permanent fund loss for this class
  of wallet and belongs in a complete risk picture, not because it should change.

## Closed / historical risks

_(Closed rows stay in the table above with Status = Closed; this section is for any
narrative context on closures — e.g. "fixed by commit `abc1234`, verified in audit
`audits/reports/YYYY-MM-DD-....md`" — that doesn't fit in the table.)_

**2026-11-12 — remediation pass `fix/audit-2026-11-12-round2`** (AW-2026-101, -104, -109, -112..124 of the audit below, test-first where a test was possible):

- **Closed:** AW-2026-101, -104 (back from Mitigated), -112, -113, -115, -116, -117, -118, -120, -122. **Accepted:** AW-2026-114 (product-owner decision: the registry is the owner's own repository and image). **Mitigated:** -107 (unchanged), -109, -119, -121, -123, -124.
- **`/sign` review:** one shared, structural review component (`TxReviewDetails.vue` + `scripts/txReview.ts`) now serves the plain and multisig blocks: amount, asset id, receiver, clawback source, app id / OnComplete / access list / reject version, key-registration keys and rounds, asset configuration and freeze details, lease. The dead algosdk-v2 fields were removed from `LooseTransaction` so the type-checker rejects the next flat binding.
- **dApp requests:** the fee ceiling and the type allow-list apply to every own-account entry; cached signatures are dropped on every removal path.
- **Wallet:** deleting an account that holds a key needs the password (E2E), an HD root with derived accounts is protected, deleting the last account persists, and the swap guard and library-built transactions are bound to the selected network.
- **Residual / accepted:** the automatic forward after a gateway payment, destroying a wallet in one tab does not lock others, the node's simulated usage can still raise a self-built fee to 0.1 ALGO, Shamir recovery below threshold, WC v2 grants `lastActiveAccount`.
- **Verification:** unit 466/466, lint, check-locales, vue-tsc clean; E2E: see the CHANGELOG-adjacent PR description.

**2026-12-24 — audit `audits/reports/2026-12-24-269f6a0-opus-5-6.md` @ `269f6a0`**
(covers `2073168..269f6a0`: remediation of AW-2026-101..124, swaps and router logins through Sign-all, asset management, plus a static review of all nine areas):

- **New:** AW-2026-125 (High), -126, -127, -128 (Medium), -129 to -136 (Low), -137 (Informational).
- **Back from Closed to Mitigated:** AW-2026-059 (see -130), -112 (see -125), -116 (see -133). The password check added for -119 is partly ineffective (see -129).
- **Confirmed Closed:** AW-2026-101, -104, -113, -115, -117, -118, -120, -122.

**2026-11-12 — audit `audits/reports/2026-11-12-2073168-fable-5-2.md` @ `2073168`**
(covers `f8a74a0..2073168`: PR #222 remediation of AW-2026-100..110 with ten review rounds, "keep the active account on pay" and "remember the last recipient", plus a full static review of all nine in-scope areas by four fresh reviewers with orchestrator re-verification of every rated finding):

- **AW-2026-100, -102, -103, -105, -106, -108 confirmed Closed. AW-2026-101, -104, -107 moved from Closed back to Mitigated:** the dApp fee ceiling is skipped for `signers: []` entries the wallet still signs (AW-2026-115, confirmed by a probe of `admitTransactions`); cached signatures survive failed answers and disconnects (AW-2026-116); the fee auto-raise still follows the node's simulated usage up to 0.1 ALGO. AW-2026-109 and -110 stay Mitigated.
- **One new High: AW-2026-112** — the multisig review on `/sign` never shows the amount, asset, asset-transfer receiver or application id (dead algosdk-v2 fields, same class as AW-2026-007/-100; present since PR #134).
- **Two new Medium:** **AW-2026-113** — `/sign`/`/payWC` label every key registration "unregister" and show no `keyreg`/`acfg`/`afrz` fields. **AW-2026-114** — the ARC-56 registry container shares the wallet's origin and runs a floating image (needs verification of what the image serves).
- **Nine new Low, one Informational:** AW-2026-115..124 (`signers: []` fee-cap bypass, signature cache residual, asset labelling without metadata, last-account delete not persisted, account delete without password / HD orphaning, QR `network=`, gateway "already paid" redirect, `access`/`rejectVersion` not shown, unchecked params in library-built flows, hygiene bundle).
- **Carried forward:** AW-2026-028 11→13 advisories (4 high) with no dependency change; all other rows unchanged.
- **Verification:** unit 435/435, lint, check-locales, build clean; E2E on the production bundle (`pay-active-account-and-last-recipient`, `sign-rekey-review`, `wallet-storage-wiped`, `direct-popup`, `wc-multisig-return`): 53 tests, 52 passed first run, one failed solely on a trace-artifact write error (ENOENT, no assertion failed) and passed on rerun. WC/Liquid/Ledger/swap/scheduler/multisig co-signing not exercised live.

**2026-10-28 — audit `audits/reports/2026-10-28-f8a74a0-fable-5-1.md` @ `f8a74a0`**
(covers `8001781..f8a74a0`: PR #211 remediation of AW-2026-080..099 with ten review rounds, plus a full static review of all nine in-scope areas by four fresh reviewers with orchestrator re-verification; same model as the remediation author, see the report's conflict-of-interest note):

- **AW-2026-080, -083, -086, -088, -089, -095, -097, -098 Closed**; -081, -082, -084, -085, -087, -090, -091, -092, -093, -094, -096, -099 confirmed Mitigated.
- **No Critical/High. Three new Medium:** **AW-2026-100** — `/sign` never displays the decoded transaction's `rekeyTo` (form-state binding; multisig row reads the nonexistent `reKeyTo` since the algosdk v3 upgrade, PR #134). **AW-2026-101** — ARC-14 "Authenticate" detector ignores `fee`, request auto-returned after one click, no dApp fee ceiling on any transport. **AW-2026-102** — payment-link `network=` switches/persists the network without confirmation; unknown value keeps old hosts and disables all genesis checks.
- **Eight new Low, one Informational:** AW-2026-103..111 (footer `v-html` guard bypass, signed cache survives reject, keyreg keys not shown, in-memory asset cache not env-scoped, fee auto-raise from unchecked params, destroy without password, clipboard mnemonic, scheduler type-agnostic guard, hygiene bundle).
- **Carried forward:** AW-2026-028 12→11 advisories; AW-2026-015 note widened (Pages/Vercel hosts header-less); AW-2026-063 `custom` skip reachable via AW-2026-102; all other rows unchanged.
- **Verification:** unit 411/411, check-locales clean, CI (build/lint/vue-tsc, unit, full E2E, CodeQL) green on PR head `3bf0348`; local E2E 62 Playwright tests (`direct-popup`, `direct-account-types`, `wc-multisig-return`, `gateway-builder-and-paid-check`, `hd-import-custom-network-selfpay`): 60 passed, 2 reported failed solely on a trace-artifact write error at `browserContext.close` (ENOENT, no assertion failed) and both passed on an immediate rerun; `pnpm audit --prod` 11 (2 high, 5 moderate, 4 low). WC/Liquid/Ledger/swap flows not exercised live.

**2026-10-28 — remediation pass `fix/audit-2026-10-28`** (AW-2026-080..099, test-first where a test was possible):

- **Closed:** 080 (HD create stores the displayed phrase; E2E fails without the fix), 083, 086, 088, 089, 095, 097, 098.
- **Mitigated:** 081 (acfg/afrz/keyreg rows and banners, `stpf`/`hb` refused; no WC/Liquid request E2E fixture), 082, 084, 085, 087, 090, 091, 092, 093, 094, 096, 099.
- **Residual:** WC/Liquid rendering of the new rows is covered by unit specs and type-checking only; `signers: []` is still offered for signing; no time floor or app-id allow-list in the gateway/scheduler checks; WC v1 and four WalletConnect stacks remain; base images unpinned; vanity worker prolongs the session; `components/tools/*` still non-functional. Review rounds 1-10 left these accepted: the scheduler guard is a deny-list (rekey, close-to, fee), not a type/receiver allow-list; the peer name shown in the request table is dApp-claimed, not verified; a peer can re-send its Liquid hello after reconnecting; a missing `user.wallet` in a Liquid answer is not treated as unbound; the gateway paid-check has no time floor; link `decimals` that differ from the asset's are not rejected on the merchant page.

**2026-10-28 — audit `audits/reports/2026-10-28-8001781-fable-5-1.md` @ `8001781`**
(covers `a5217ae..8001781`: PR #210 remediation of AW-2026-076..079 and its CI deploy, plus a full static review of all nine in-scope areas with four parallel reviewers and orchestrator re-verification of every rated finding):

- **AW-2026-076, -077, -078, -079 Closed** — remediations confirmed in source and by `gateway-url-validation`, `import-wallet-validation`, `walletPersist` and `fees` specs at HEAD.
- **Two new High:** **AW-2026-080** — HD "create" mode shows and confirms a mnemonic different from the one stored (`HdWallet.vue:116` passes `undefined`, `wallet.ts:1274` generates a second phrase), so the user's backup cannot restore the account; present since 2026-07-01 and missed by thirteen audits. **AW-2026-081** — WC/Liquid sign `acfg`/`afrz`/`keyreg` with no type-specific fields displayed (clawback/manager handover, asset destroy, `nonParticipation`), one click via "Sign all"; Direct refuses these kinds.
- **Four new Medium:** AW-2026-082 (WC/Liquid app create/update without program fingerprint; `lease`/`foreignApps` never shown), AW-2026-083 (`fee=` URI unit mismatch, 1000× flat fee, uncapped), AW-2026-084 (merchant gateway "paid" on any address+note-prefix match), AW-2026-085 (scheduler API transactions unvalidated into /sign and /signAll).
- **Eleven new Low, three Informational:** AW-2026-086..099 (startup genesis-hash check inactive, ARC-14 realm/host binding, rekey chain resolved by UI env, duplicate account entries, indexer decimals cache, gh-pages permissions, supply-chain policy, Docker/headers, SW-precached `config.json`, ARC-56 owner href, WC request attribution / `signers: []`, Liquid residuals, Biatec Scan silent ARC-14, hygiene residuals).
- **Carried forward:** AW-2026-063 residual widened (`Sign.vue` genesisID-only for /sign deep links, `custom` env skips the dApp check); AW-2026-028 count 9→12; all other Open/Mitigated/Accepted rows unchanged.
- **Verification:** unit 352/352, lint, check-locales, build clean; E2E 52/52 (`direct-popup`, `gateway-url-validation`, `import-wallet-validation`, `multi-tab-wallet`, production bundle); `pnpm audit --prod` 12 advisories (3 high, 5 moderate, 4 low). Other E2E specs and live WC/Liquid/Ledger/swap flows not run.

**2026-10-22 — audit `audits/reports/2026-10-22-a5217ae-copilot.md` @ `a5217ae`**
(covers `0720e12..a5217ae`: `SECURITY.md` disclosure policy expansion, stable deployment tag bump, plus a full static review of all nine in-scope areas):

- **No Critical/High finding.** All prior open and mitigated rows carry forward unchanged (zero `src/` files changed between `0720e12` and `a5217ae`).
- **Four new findings (2 Medium, 2 Low):** **AW-2026-076 (Medium):** unvalidated URL-supplied `:href` (`origcode`, `settings.cancel`), auto-submitted `<form :action="settings.success">`, and `config/setHosts` mutation on the public `/gateway` (`Merchant.vue`) page. **AW-2026-077 (Medium):** `SignAll.vue` omits network genesis verification (`checkTxGenesis`) and Falcon-1024 fee estimation, and `ScheduledPaymentDetail.vue:498` passes `{ txx: grouped[0] }` to `signer/toSign`. **AW-2026-078 (Low):** `wallet/importWallet` accepts arbitrary strings into IndexedDB without validating ciphertext format/size or logging out an already-open wallet. **AW-2026-079 (Low):** `wallet/deleteAccount` matches by `name && addr` without checking `index === -1`, so `splice(-1, 1)` deletes the last account in `privateAccounts` on a name mismatch.
- **Fix pass (branch `fix/audit-2026-10-22`):** AW-2026-076..079 addressed in code with unit specs (`merchantGateway`, `walletPersist`, `fees`) and E2E specs (`gateway-url-validation`, `import-wallet-validation`); rows moved to `Mitigated` until the next audit confirms them.
- **Verification:** unit 326/326, lint, check-locales, build clean; `direct-popup.spec.ts` signing + unauthorized-sender E2E checks 2/2 passed; `pnpm audit --prod` unchanged at 9 advisories.

**2026-10-17 — audit `audits/reports/2026-10-17-0720e12-sonnet-5-5.md` @ `0720e12`**
(covers `81f2044..0720e12`: AW-2026-071/073 remediation, "prevent silent wallet loss" storage persistence + flag cookie, Swap balance refresh, Direct mobile layout, dependency refresh, E2E CI speed-up):

- **No Critical/High/Medium finding.** AW-2026-071 re-verified (Mitigated); AW-2026-073 stays Accepted. No row changed status; every row whose cited files are untouched since `81f2044` carries forward unchanged.
- **AW-2026-074 (New, Low):** the `awallet_had_wallet` flag cookie is origin-wide, script-readable and sent to the server. **AW-2026-075 (New, Informational):** Swap balance refresh depends on the configured indexer; `executeAndRefresh` has no early-return guard.
- Unit 326/326, lint, check-locales, build clean; `pnpm audit --prod` unchanged at 9 advisories. E2E suite and live WC/Liquid/Ledger/swap flows not run.

**2026-10-11 — audit `audits/reports/2026-10-11-81f2044-sonnet-5-5.md` @ `81f2044`**
(covers `604098a..81f2044`: remediation PR #197 for AW-2026-059..066/068..070, Direct for every account type, `?lang=` hint, Direct application create/update/delete):

- **No Critical/High finding.** The remediation was re-traced in source: AW-2026-059/061/064/068/070 stay Closed; 060/062/063/065/066/069 stay Mitigated with the residuals already recorded. Unit 299/299, lint, check-locales, build clean; `direct-app-lifecycle` + `multi-tab-wallet` E2E 16/16.
- **AW-2026-071 (New, Medium):** Direct signs contract create/update/delete with a hash-only code review. **AW-2026-072 (New, Informational):** auto-send after the multisig return. **AW-2026-073 (New, Low):** cross-tab merge lets the saving tab's copy win.
- `pnpm audit --prod` unchanged at 9 advisories. Other E2E specs and live WC/Liquid/Ledger/swap flows not run.

**2026-10-10 — remediation pass `fix/audit-2026-10-10`** (AW-2026-059..066, 068..070, test-first):
`scripts/walletPersist.ts` (account merge, allow-list serialization, password policy), saveWallet now refuses to
overwrite a record it cannot decrypt and locks the stale tab, `createWallet` logs out first, `scripts/dappRequestChecks.ts`
(group completeness on all four transports, genesis hash check blocking in the request table), WC v1 requests through the
shared admission, Direct network-change warning + appl refusal on unknown networks, deferred popup resize.
Residual: v1 auto-approve on pairing, `wc` table not re-keyed on password change, dApp pre-signed blobs unverified,
`/payWC` path without the genesis block, AW-2026-067 unchanged. Tests: `playwright/unit/{walletPersist,dappRequestChecks,directNetworks}.spec.ts`,
`playwright/e2e/multi-tab-wallet.spec.ts`, new cases in `direct-popup.spec.ts`.

**2026-10-10 — audit `audits/reports/2026-10-10-604098a-sonnet-5-5.md` @ `604098a`**
(covers `381ae2b..604098a`: Biatec Direct "sign on every network", popup UI refresh, CI Docker login order):

- **No Critical/High finding.** Direct now resolves the request's network from the full 32-byte genesis hash, shows it on every request (warning for unknown networks), binds each transaction to that hash and a consistent genesis ID, and picks rekey mappings from the verified network (partial improvement over AW-2026-063 for Direct only).
- **AW-2026-068 (New, Medium):** the "grants are network-bound" property recorded on 2026-10-07 no longer holds; the session's `genesisHash` is stored but never read. **AW-2026-069 (New, Low):** ARC-56/simulation/asset-name enrichment is suppressed on foreign networks, so reviews are thinner. **AW-2026-070 (New, Informational):** pre-verification window resize; duplicated hash table.
- **All of AW-2026-059..067 carried forward unchanged** (the files behind them were not modified); AW-2026-059 (High) remains the top open item.
- **Verification:** unit 181/181, lint, check-locales, build clean; `direct-popup.spec.ts` 33/33. `pnpm audit --prod` 9 advisories, unchanged. Other E2E specs and live WC/Liquid/Ledger/swap flows not run.

**2026-10-07 — audit `audits/reports/2026-10-07-381ae2b-fable-5-1.md` @ `381ae2b`**
(covers `fdce6c2..381ae2b`: the AW-2026-049..058 remediation pass `fbecfe7` and
the new **Biatec Direct** relay-free popup + postMessage dApp transport `b1540ea`):

- **Direct transport reviewed in full, no Critical/High finding in it.** Origin is
  the browser-verified `event.origin` cross-checked with `window.opener`, one
  request per popup, grants network-bound and persisted via an atomic
  read-modify-write under a Web Lock, only fully displayable transaction kinds
  signed, ARC-60 domain bound to a verified origin (an improvement over WC/Liquid).
  `playwright/e2e/direct-popup.spec.ts` run at HEAD: 25/25 pass incl. negative cases.
- **AW-2026-059 (New, High):** the new cross-tab merge protects only
  `direct:sessions`; a second unlocked tab (or the popup's /payWC detour) that
  merely navigates re-saves its stale `privateAccounts` and can erase an account
  created in the other tab, key included.
- **AW-2026-060 (New, Medium):** a stale tab's automatic save re-encrypts the
  wallet with the *old* password after a password change (decrypt failure is
  swallowed), so rotation is ineffective.
- **AW-2026-061 (New, Medium):** `createWallet` serializes the currently open
  wallet (secrets + wrapped password) into the new wallet record; `/new-wallet` has
  no guard.
- **AW-2026-062 (New, Medium):** the opt-in WalletConnect v1 handler has none of the
  shared admission guards and approves sessions without a prompt → **AW-2026-051
  reopened as Mitigated**; AW-2026-024 raised to Medium.
- **AW-2026-063 (New, Medium):** WC/Liquid transactions are checked by `genesisID`
  string only; a transaction with `gen` omitted and a foreign `gh` gets no warning;
  mismatch does not block Sign. Direct's `txnGenesisMatches` is the model fix.
- **AW-2026-064/065/066 (New, Low), AW-2026-067 (New, Informational):** group
  completeness unchecked; `signer.signed` polluted by dApp pre-signed blobs and not
  reset on logout; empty passwords accepted and whole state serialized; Direct
  residual observations.
- **Prior remediation independently re-verified:** 049, 050, 052 (Liquid), 053 (more
  complete than claimed), 054, 055 (cap keys off env label, not host), 056 (inline
  secrets remain in wallet workflows), 057 confirmed; **058 Closed but via
  `payFrom = txn.sender`, not `fatal`** (wording corrected).
- **Dependencies:** `pnpm audit --prod` 9 advisories (4 high, 4 moderate, 1 low), up
  from 8 (new `sprintf-js` via xhd-wallet-api>jest). No install scripts.
- **Verification:** unit 160/160, lint, check-locales, build all clean at HEAD;
  Direct E2E spec run (25/25); other E2E specs, live WC/Liquid, swaps, Ledger not run.

**2026-10-04 — remediation pass following `audits/reports/2026-10-04-fdce6c2-sonnet-5-5.md`** (branch `fix/audit-2026-10-04`):

- **AW-2026-049 (Mitigated):** new `scripts/liquid/guards.ts`. `assertLiquidServiceOrigin` (https, default port, named host; trusted Biatec hosts, the wallet's own registrable domain, or localhost-on-localhost) runs in `liquid/connect` before any request; `assertLiquidChallenge` (16..48 bytes, so it cannot be a 64-byte ARC-60 digest; no `TX`/`MX`/`Program`/`ProgData`/`appID`/`arc` prefix) runs in `signer/signLiquidChallenge` and before the passkey prompt.
  Residual: the challenge guard is a denylist plus a length cap; the trusted-service allowlist is the primary control. Self-hosted services must be listed in `VITE_LIQUID_SERVICE_HOSTS`.
- **AW-2026-051 / -052 / -057 (Closed / Mitigated):** Liquid and WalletConnect transaction requests whose sender is not a session-approved account are rejected with 4100; Liquid input is bounded (payload size, 16 txns/items, 50 pending requests), undecodable input is answered with 4200, peer ids already pending are refused, peer metadata is length-capped with https-only icons and `referrerpolicy="no-referrer"`. Leftover `liquid:cred:*` entries are not yet cleaned up (hence Mitigated).
- **AW-2026-050 (Mitigated):** Liquid ARC-60 requests show an explicit "identity declared by the app, unverified" warning; the circular domain check itself is inherent to the protocol and remains.
- **AW-2026-053 (Mitigated):** new `algod/getCheckedTransactionParams` (genesis cross-check + abnormal-fee refusal) is used by the Folks lend/opt-in, swap app opt-in and account-overview key-registration flows; `assertParamsMatchNetwork` also rejects abnormal node fees; `assertSwapTransactionSafe` rejects any transaction fee above 0.5 ALGO. Not yet covered: flows that call `algodClient.getTransactionParams()` directly (`store/participation.ts`, `store/arc14.ts`, `ScheduledPaymentDetail.vue`, `estimateRequiredFee`).
- **AW-2026-054 (Closed):** opt-out dialog shows the close-to address; `optOutAsset` refuses if the node's creator differs from what the user confirmed.
- **AW-2026-055 (Mitigated):** a "trusted" ARC-56 verdict is capped at "warning" on hand-configured (`custom`) nodes; registry integrity pinning remains open (AW-2026-041).
- **AW-2026-056 (Mitigated):** `liquid-auth.yml` passes secrets via `env:`. Image digest pinning, pod securityContext and NetworkPolicy are not changed in this pass (require cluster-side verification).
- **AW-2026-058 (Closed):** `/payWC` refuses to sign when the route account is not the transaction sender. Liquid/WC `summary.from` now reads `decoded.sender`.

**2026-10-04 — audit `audits/reports/2026-10-04-fdce6c2-sonnet-5-5.md` @ `fdce6c2`**
(covers `071d4f6..fdce6c2`, 53 commits: Liquid Auth transport, Folks USDC<->fUSDC lend flow, asset opt-out, ARC-56 risk icon, Ledger refactor, multisig WC fix, Playwright migration, dependency refresh):

- **AW-2026-049 (New, High):** `signer/signLiquidChallenge` signs the Liquid service's challenge bytes raw with the account key; service origin is taken from the pasted `liquid://` link without validation, and no Algorand signing prefix (`TX`, `MX`, `Program`...) is rejected. A hostile link can yield a valid transaction signature. Re-read and confirmed by the orchestrator.
- **New Medium:** AW-2026-050 (Liquid peer unauthenticated/self-declared origin), -051 (txn requests not scoped to approved accounts), -052 (unbounded Liquid input), -053 (Folks path lacks genesis check/fee cap), -054 (opt-out close-to from node), -055 (ARC-56 trusted verdict on unauthenticated inputs). **New Low:** -056, -057, -058.
- **No prior row regressed.** AW-2026-043/-044/-045/-039/-040/-041/-005 remain Mitigated; -048, -010, -011, -012, -015, -016, -017, -021, -022, -024, -026, -028 remain Open (AW-2026-021 not re-traced in depth after the #171 UX change). AW-2026-046 holds (Liquid also scopes ARC-60 to the paired address).
- **Dependencies:** `pnpm audit --prod` 8 advisories (4 high, 3 moderate, 1 low), down from 18.
- **Verification:** unit tests 80/80, `check-locales`, lint, `build` clean. Playwright E2E and live Liquid/WalletConnect/Ledger/swap flows were not run.

**2026-08-22 — audit `audits/reports/2026-08-22-071d4f6-github-copilot.md` @ `071d4f6`**
(covers `7564250..071d4f6`, 28 commits: DEX/ARC-60 remediation, Falcon-1024
accounts, usage-based fees, Biatec Scan/explorer integration, WalletConnect
lifecycle changes, and deployment updates):

- **AW-2026-048 (New, Medium):** ARC-60 AUTH decoding accepts arbitrary
  base64 bytes without requiring the JSON object mandated by ARC-60. The UI
  enables signing when it can show only opaque base64, and does not show the
  authenticator data/hash derivation. Optional `hdPath` is accepted but not
  validated or displayed. A malicious DApp can obtain a signature over content
  the user cannot meaningfully review.
- **AW-2026-043 (Mitigated, not Closed):** commit `0b3947e` correctly rejects
  foreign senders, rekey, ALGO close, and asset close before all three
  aggregator signing calls. The validator does not constrain ordinary payment
  or asset-transfer receiver/amount, fees, application calls, or net effects.
  A compromised API can still return an ordinary transfer of the user's
  spendable balance that passes validation and is signed with the raw key.
- **AW-2026-044 (Mitigated, not Closed):** ARC-60 now compares the requested
  domain with `session.peer.metadata.url` and shows that peer in the UI. Peer
  metadata is DApp-supplied, however, so a malicious DApp can spoof both values
  at session creation. WalletConnect supplies `verifyContext` on each
  `session_request`, but the current handler ignores it.
- **AW-2026-045 (Mitigated, not Closed):** Biatec's second route request now
  includes the slippage-adjusted minimum and checks the returned
  `outputAmount`. Both that amount and the signed transactions come from the
  same API response; the execute-time group is still neither re-simulated nor
  re-confirmed and is not bound to the previewed bytes.
- **AW-2026-046 (Closed):** approved addresses are extracted from the request's
  active WalletConnect session and enforced inside `signer/signArc60Data`
  before signing.
- **AW-2026-047 (Closed as non-defect):** the current ARC-60 draft explicitly
  mandates `EdDSA(SHA256(data) + SHA256(authenticatorData))`; the implementation
  is conformant and adding a private prefix would break interoperability.
- **Falcon-1024 review:** no new finding. Mnemonic generation uses Web Crypto,
  derivation is scheme-domain-separated, key material is covered by encrypted
  wallet persistence, export is password-gated/redacted, signing emits and
  verifies the SDK `pqsig` envelope over `bytesToSign()`, and fee adjustment has
  a 0.1 ALGO cap. No live network Falcon transaction was available for E2E
  confirmation.
- **Dependencies:** `pnpm audit --prod` reports 18 advisories (0 critical, 13
  high, 3 moderate, 2 low), up from 15. New `falcon-1024@0.2.0` has no install
  scripts and no reported advisory. WalletConnect v1 remains the highest-value
  dependency removal.
- **Verification:** `pnpm run test:unit` (17/17), `pnpm run check-locales`, and
  `pnpm run build` all pass. Cypress/browser E2E was not run; no live DApp,
  funded swap, or Falcon-enabled chain fixture was available.

**2026-08-04 — audit `audits/reports/2026-08-04-7564250-fable-5.md` @ `7564250`**
(covers `4cb0443..7564250`, 21 commits: ARC-60 `algo_signData` support, DEX
aggregator rework incl. Biatec combined-split routing and the opt-in stage
router, custom-network genesis fix, session-timeout UX):

- **AW-2026-043 (New, Critical):** all three DEX aggregators
  (`biatec.ts`/`folks.ts`/`deflex.ts`) take transactions returned by a remote
  HTTP API, decode them, and sign them with the account's **raw `sk`** with no
  validation of any field and no display to the user. A malicious or
  compromised aggregator API can return a transaction with `closeRemainderTo`,
  `assetCloseTo`, or `rekeyTo` set and the wallet signs and submits it
  silently — bypassing the entire reviewed-signing pipeline the AW-2026-001
  remediation built. This is **pre-existing code** that earlier audits did not
  trace, not a regression introduced this cycle. Highest-value fix: reject any
  aggregator-returned group containing those three fields or a foreign
  `sender`, before signing.
- **AW-2026-044 (New, High):** the new ARC-60 domain-binding check is
  self-referential. `validateAuthenticatorDataDomain` compares
  `authenticatorData[0..32]` against `SHA-256(domain)`, but **both** values
  arrive inside the same DApp-controlled WalletConnect request and are never
  compared to the real session peer (`session.peer.metadata.url`) or
  `verifyContext`. A malicious DApp can therefore obtain a valid AUTH
  signature binding any domain it names — the exact attack the function's own
  source comment claims to prevent. `wc.ts` has no `verifyContext` handling on
  the `session_request` path at all.
- **AW-2026-045 (New, Medium):** Biatec's `execute()` issues a **second**
  `postApiV1RouterRouteTxs` call and signs _that_ response, while the
  simulation preview the user reviewed was computed from the `getQuote()`
  response. The AW-2026-039 preview therefore does not describe the bytes
  actually signed on this path; a dishonest router can return a benign route
  to the simulated call and a hostile one to the executed call.
- **AW-2026-046 (New, Low):** ARC-60 signing resolves the DApp-supplied
  `signer` through `ensureAccount` (whole wallet), not the session's approved
  accounts — same shape as the open AW-2026-016.
- **AW-2026-047 (New, Informational, needs verification):** the ARC-60 digest
  has no domain-separation tag and the account ed25519 key now signs two
  payload formats. No practical risk today (preimage resistance); flagged for
  confirmation against the final ARC-60 spec.
- **Prior fix pass now committed and independently re-verified:** AW-2026-039,
  -040, -041, -042 were recorded as "uncommitted" by the previous registry
  update; all four are on `master` at HEAD and confirmed in source. AW-2026-042
  stays Closed (the one bare `target="_blank"` remaining, `Settings.vue` L272,
  is a `data:` download link with no remote origin). AW-2026-039's residual
  risk is **raised**, not lowered, by AW-2026-045.
- **AW-2026-005 (Mitigated, scope narrowed deliberately):** commit `15999bf`
  makes `assertParamsMatchNetwork` and `Sign.vue`'s `fatal` computed return
  early when `env === "custom"`. Correct fix for a real bug ("custom" is a UI
  placeholder, not a genesis id), but custom-endpoint users now get no genesis
  cross-check at all. Residual exposure already tracked by AW-2026-010.
  Recorded so this is not later mistaken for a regression.
- **AW-2026-012 (Open, improved not closed):** `Footer.vue` gained a live
  countdown and a "Log out now" button, plus correct cs/sk/ru plural rules in
  `i18n.ts`. "Continue Session" still requires no password re-entry, which is
  the substance of the row.
- **No prior row regressed.** `store/{publicData,wallet,arc14}.ts`,
  `shared/wc.ts`, `index.html`, `docker/`, `.github/` are byte-identical to
  `4cb0443`, so AW-2026-010, -011, -015, -016, -017, -021, -022, -024, -026
  carry forward unchanged.
- **Dependencies:** `pnpm audit --prod` → 15 advisories (0 critical, 9 high, 4
  moderate, 2 low), up from 10 — advisory-database growth and new transitive
  paths, not new direct risk. New direct dep `tweetnacl@^1.0.3` (ARC-60
  signing) is clean. Noted under AW-2026-028: `@stablelib/ed25519` signature
  malleability is the only crypto-primitive advisory in the set; it arrives via
  the WalletConnect chain, not `algosdk`, so it does not affect transaction or
  ARC-60 signing.
- **Verification:** `pnpm run build` (vue-tsc + vite + PWA) and `pnpm run
check-locales` both clean at HEAD — AW-2026-035 not regressed, locale parity
  holds. Cypress not run (documented sandbox limitation); no live WC session,
  swap execution, or Ledger device test — the Critical and High findings are
  source-traced, not demonstrated against a running deployment.

**2026-07-30 — audit `audits/reports/2026-07-30-4cb0443-grok-4-5.md` @ `4cb0443`**
(covers `6f2b077..4cb0443`: simulation-before-sign, ARC-56, ARC-14 UX, genesis
CAIP-10 fix, swap route sim, CI/CD/K8s):

- **AW-2026-037 (Closed, independently re-verified):** FAQ answers use
  `<i18n-t>` with component-owned link URLs; locale HTML guard still in
  `check-locales`. Prior registry note about "uncommitted fix" is obsolete —
  fix is on `master`.
- **AW-2026-038 (Closed as intentional design, registry correction):** The
  prior registry claimed an uncommitted restore of `App.vue` `initWc()`.
  At `4cb0443` that bootstrap is **still absent**; `CLAUDE.md` documents
  deliberate non-init-on-refresh to avoid unexpected fraudulent sign
  requests. Not re-opened as a bug solely for missing auto-init. Product
  follow-up (optional): surface "WC not listening" when sessions exist but
  client is null.
- **AW-2026-005 (Mitigated, improved):** `assertParamsMatchNetwork` now
  compares genesis hash via base64url CAIP-10 alphabet (commits in the
  `3d1b90a` / network-switch signing window).
- **New Open:** AW-2026-039 (Medium simulation trust/copy), AW-2026-040
  (Low Deflex default API key), AW-2026-041 (Low ARC-56 registry integrity),
  AW-2026-042 (Low residual tabnabbing links).
- **Not raised:** Ledger `toByte()` vs HD `bytesToSign()` — Ledger app API
  expects msgpack (`INS_SIGN_MSGPACK`); difference is by device contract.

**2026-07-30 — fix pass following `audits/reports/2026-07-30-4cb0443-grok-4-5.md`**
(applied on top of `4cb0443`, uncommitted at time of this registry update; to be
independently re-verified by the next audit run):

- **AW-2026-042 (Closed):** added `rel="noopener noreferrer"` to the three
  flagged `target="_blank"` anchors (`Login.vue`, `NewWallet.vue`'s translate-
  wiki link, `ScheduledPayments.vue`'s xGov#90 link). While auditing, also
  upgraded the two remaining `rel="noreferrer"`-only links
  (`Donation.vue`'s allo.info link, `PaymentGateway.vue`'s "try it out"
  button) to the explicit `noopener noreferrer` pair the report recommended
  as the app-wide convention. A repo-wide `grep -r 'target="_blank"'`
  confirms every remaining occurrence now carries `rel="noopener noreferrer"`.
- **AW-2026-041 (Mitigated):** `Arc56CallDetails.vue` now always renders the
  raw 4-byte method selector (hex) and the SHA-256 program hash alongside any
  registry-sourced contract/method name, for every trust level where they're
  known — so a technical user can independently cross-check the fetched
  label against the actual on-chain bytecode instead of trusting the
  registry response outright. New locale keys `arc56.raw_selector` /
  `arc56.program_hash` added to all 10 locale files. Not Closed: the registry
  fetch itself (`scripts/arc56/registry.ts`) still has no integrity pin/
  signature — that remains a larger follow-up (a build-time checksum
  manifest or signed registry).
- **AW-2026-040 (Mitigated):** `scripts/aggregators/deflex.ts`'s
  `DEFAULT_DEFLEX_API_KEY` now carries a comment documenting it as an
  intentional public/shared fallback identifier, not a secret, matching the
  report's "treat default as anonymous/public in docs" recommendation. Not
  Closed: the key itself was not rotated (this repo has no ability to
  contact Deflex to do so) and quote requests still pass it in the query
  string rather than a header (unverified whether Deflex's API accepts a
  header instead — changing this blind risked breaking swap quotes).
- **AW-2026-039 (Mitigated):** softened simulation copy in both the `connect`
  (WC batch table / SignAll panel) and `swap` (route preview) locale
  namespaces across all 10 locale files — "Simulation succeeded" / "You
  would actually pay" became "The node reports no errors" / "The node
  reports you would pay", and both `simulation_disclaimer` strings now
  explicitly warn that the preview is reported by the configured node and
  not independently verified, and that a compromised/malicious node could
  show a misleading result. Added a new `connect.simulation_source` string
  and a small "Previewed against node: `<host>`" badge to both
  `TransactionGroupSimulation.vue` (WC/SignAll panel) and
  `SwapRouteDiagram.vue` (swap route panel), reading the host from
  `store.state.config.algod` so the user can see which node produced the
  preview without having to check Settings. Not Closed: simulation still
  runs exclusively against the user-configured algod client (the
  architectural trust-in-node issue this finding is fundamentally about,
  shared with AW-2026-010/011) — no "explicit run" gating or elevated
  unpinned-node warning was added.
- Verified via `pnpm run check-locales` (all 10 locales pass), `pnpm run
check-typescript-errors-vue` (clean), `pnpm run lint` (no new
  errors/warnings), and `pnpm run build` (vue-tsc + vite + PWA precache,
  clean).

**2026-07-16 — fix pass following `audits/reports/2026-07-16-6f2b077-fable-5.md`**
(applied on top of `6f2b077`, uncommitted at time of this registry update; to be
independently re-verified by the next audit run):

- **AW-2026-037 (Closed):** removed the `v-html` sink in `src/pages/FAQ.vue`
  entirely, rather than escaping it (escaping wasn't viable here since the
  answers deliberately embed real links). The 10 FAQ answer keys that
  contained `<a href="...">label</a>` markup (`general.a5`, `biatec.a1`-`a5`,
  `actions.a4`, `swap.a1`, `backup.a4`, `backup.a5` — 13 anchors total) were
  migrated across all 10 `src/locales/*.json` files: the answer string now
  contains only plain `{link1}`/`{link2}` placeholder tokens, and the
  translated visible label moved to a new sibling key
  (`<answerKey>_link1`/`_link2`). `FAQ.vue` renders each answer via
  vue-i18n's `<i18n-t :keypath="item.a">` component with `#name`/`#link1`/
  `#link2` named slots; the slot content is a real `<a>` element with a
  hardcoded URL (never translated, never attacker-influenceable) and
  `target="_blank" rel="noopener noreferrer"`, so translated locale content
  is interpolated as vue-i18n message parameters, never parsed as an HTML
  string. `scripts/check-locales.ts` gained a second check
  (`collectHtmlLikeValues`/`HTML_TAG_PATTERN`) that fails the build if any
  locale value (in any of the 10 files) matches an HTML-tag shape, so a
  future translation PR or feature can't silently reopen this or a similar
  sink. Verified: `pnpm run build` (vue-tsc + vite) and `pnpm run
check-locales` both pass; a headless Playwright check against the running
  dev server confirmed all 13 links render as real anchors with correct
  href/label pairs and `rel="noopener noreferrer"`, search-by-link-text still
  works, and — the key regression test — injecting a
  `<img src=x onerror="...">` payload into a locale value and reloading the
  page rendered it as inert escaped text (`&lt;img ... &gt;`) with zero
  script execution and zero console errors, then the test file was restored.
- **AW-2026-038 (Closed):** restored `App.vue`'s `initWc()` bootstrap
  (`mounted()` call + `walletIsOpen` watcher dispatching `wc/init`, guarded
  by `if (state.wc.web3wallet) return`) that commit `9471074` had removed.
  This is a straight revert to the previously-working, CHANGELOG-documented
  behavior ("WalletConnect now connects as soon as the wallet is opened");
  `CLAUDE.md` gained a note marking this bootstrap load-bearing so a future
  refactor doesn't drop it silently again. Verified via `pnpm run build`
  (no type errors) and by confirming the dev server produces no console
  errors on load with the restored watcher/mounted-hook wiring.
- `CHANGELOG.md` and `CLAUDE.md` updated to document both fixes for future
  readers/audits.

**2026-07-16 — audit `audits/reports/2026-07-16-6f2b077-fable-5.md` @ `6f2b077`
(independent re-verification of the `57a1002` fix pass, plus review of the
auth/FAQ/mobile redesign and WC-summary fix landed since `4483920`):**

- **AW-2026-035 / AW-2026-036 (Closed, confirmed):** the fix pass the previous
  registry update described as "uncommitted" is now committed as `57a1002`.
  AW-2026-035 re-verified end-to-end: `typescript` pinned back to `^6.0.3` and
  the full `pnpm run build` (vue-tsc + vite + PWA) re-run clean at `6f2b077`.
  AW-2026-036 re-verified in source: `Changelog.vue` escapes every line before
  tag construction; `Footer.vue` escapes all interpolated values in
  `brandLineHtml`.
- New findings: **AW-2026-037** (Medium — the redesigned `/faq` renders locale
  answer strings containing intentional `<a>` HTML via `v-html`, adding all 10
  locale files to the XSS trust boundary; no live payload today) and
  **AW-2026-038** (Low — commit `9471074` removed the `App.vue` WalletConnect
  bootstrap, so approved-session sign requests are silently not received until
  the user manually clicks "Init WC" on `/account/connect`; functional
  regression of documented intent, not an exploit path). Full writeups in the
  new report.
- Positive changes verified (no finding ID): commit `cac4537` fixed the
  WalletConnect request summary to read asset/amount from
  `decoded.assetTransfer`/`decoded.payment` (previously blank on every real
  transaction) and added asset/amount rows to the per-transaction detail
  expansion; commit `6f2b077` renders transaction-table sender/receiver through
  the tap-to-reveal `AlgorandAddress` component (extends the AW-2026-004 fix).
- All other Open/Mitigated rows re-verified, none regressed, none newly
  resolved (backing files unchanged since `4483920`). `pnpm run check-locales`
  passes (including ~170 new `faq.*` keys); `pnpm audit --prod` advisory set
  identical to the prior audit (AW-2026-024/-028 unchanged).

**2026-07-10 — fix pass following `audits/reports/2026-07-10-4483920-sonnet-5.md`**
(applied on top of `4483920`, uncommitted at time of this registry update; to be
independently re-verified by the next audit run):

- **AW-2026-035 (Closed):** `package.json`'s `typescript` devDependency pinned
  back to `^6.0.3` (the version `vue-tsc@3.3.7` and the current `tsconfig.json`
  were built against), lockfile updated via `pnpm install`. Re-ran `pnpm run
build` (`vue-tsc --noEmit && vite build`), `pnpm run
check-typescript-errors-vue`, and `pnpm run lint` end-to-end — all pass
  cleanly at this fix.
- **AW-2026-036 (Closed):** added an `escapeHtml()` step (escaping `&`, `<`,
  `>`) in `src/pages/Changelog.vue`'s `renderInline()`, applied to every line
  of `CHANGELOG.md` before any HTML tag is added, so raw angle brackets in the
  source markdown can no longer be interpreted as markup by the `v-html` sink.
  `src/components/Footer.vue`'s `brandLineHtml` computed property now escapes
  the two non-hardcoded interpolated values (`name`, `envStatus`) the same
  way, closing the pattern before a future change could thread a
  less-trusted value through it.
- Not addressed in this pass: **AW-2026-012**'s recommendation (require
  password re-entry on "Continue Session" / the header keepalive button) was
  left open — it's a UX/security tradeoff (how often a user should have to
  re-enter their password during active use) that warrants a product decision
  rather than a mechanical fix, and touches the always-visible header prolong
  button in addition to the warning dialog. Remains Open for a future audit or
  explicit follow-up.

**2026-07-10 — audit `audits/reports/2026-07-10-4483920-sonnet-5.md` @ `4483920`
(independent re-verification of the `770dc8d` fix pass, plus review of the
branding/changelog/dependency changes landed since `ebe2059`):**

- **AW-2026-025 / AW-2026-027 (Closed, confirmed):** the fix pass described
  below (previously "uncommitted") is now committed as `770dc8d`. Both fixes
  re-verified directly in source at `4483920`: `changePassword` commits the new
  password via `setIsOpen`; `logout`/`destroyWallet` both call
  `clearDerivedKeys()`.
- **AW-2026-012 (description corrected, remains Open):** re-traced
  `components/Footer.vue`'s session timer end-to-end. The prior wording ("no
  auto-lock/session timeout; keys persist indefinitely") does not match current
  code — a working 5-minute timeout exists and does clear `privateAccounts` on
  expiry. Corrected description: the timeout exists, but its renewal path
  (`wallet/prolong`, triggered by the "Continue Session" button) requires no
  password re-entry, so brief physical access during the 30-second warning
  window is enough to keep a session alive indefinitely. See the new report for
  the full trace.
- New findings from this audit: **AW-2026-035** (High — `pnpm run build` broken
  at HEAD by the `typescript@7.0.2` bump; build/CI availability issue, not an
  exploit path) and **AW-2026-036** (Medium — new `/changelog` page pipes
  unescaped `CHANGELOG.md` markdown into `v-html`; latent stored-XSS sink, no
  live payload today). Full writeups in the new report.
- No prior "Open"/"Mitigated" row regressed. `pnpm run check-locales` and
  `pnpm audit --prod` re-run; locale parity holds, dependency advisory set
  unchanged from AW-2026-024/-028's prior characterization.

**2026-07-09 — fix pass following `audits/reports/2026-07-09-ebe2059-fable-5.md`**
(applied on top of `ebe2059` as commit `770dc8d`, independently re-verified by
`audits/reports/2026-07-10-4483920-sonnet-5.md` @ `4483920`):

- **AW-2026-025 (Closed):** `changePassword` (`store/wallet.ts`) now commits
  `setIsOpen({ name, pass: passw2 })` after successfully re-encrypting the wallet
  record, so `state.pass` (and therefore every subsequent `saveWallet`) uses the
  _new_ password instead of the old one it had been left holding from the
  `openWallet` verification step. `Settings.vue`'s `changePasswordClick` now
  `await`s the dispatch and only shows the success toast when it actually
  returns `true`.
- **AW-2026-027 (Closed):** added `clearDerivedKeys()` to
  `scripts/encoding/walletCrypto.ts`, dispatched from both the `logout` and
  `destroyWallet` actions in `store/wallet.ts`, so cached non-extractable AES
  keys don't outlive the session.

**2026-07-09 — audit `audits/reports/2026-07-09-ebe2059-fable-5.md` @ `ebe2059`
(independent verification of the remediation pass in commit `ebe2059`):**

All closures claimed by the 2026-07-09 remediation pass were independently
re-verified in source and confirmed. Closed at this audit: AW-2026-001, -002,
-003, -004, -006, -007, -008, -009, -013, -014, -018, -019, -020, -023.
Mitigated (confirmed): AW-2026-005 — genesis id + CAIP-10 hash cross-check in
`store/algod.ts` covers all three transaction-building paths, but node-supplied
balance/asset data is still trusted and the CAIP-10 reference list is itself the
unpinned external source flagged by AW-2026-011 (whose value as a target this
mitigation increases — noted on that row).

New at this audit: AW-2026-025 (High — `changePassword` silently reverted by the
next auto-save; fix by updating `state.pass` to the new password before
returning, and awaiting the action in `Settings.vue`), AW-2026-026, AW-2026-027,
AW-2026-028 (Low — see the report for full writeups).

Note: this registry's header/first line was corrupted by the previous update (a
stray row of status cells prepended before the title); repaired as part of this
audit's registry update with no row data lost.

**2026-07-09 — remediation pass following `audits/reports/2026-07-09-4f915d4.md`**
(statuses updated as part of the fix work; independently re-verified by
`2026-07-09-ebe2059-fable-5.md`, see above):

- **AW-2026-001 (Closed):** `closeRemainderTo`/`assetCloseTo` is now extracted and
  rendered as a red `Message severity="error"` warning (with explanatory copy,
  localized in all 10 locales) in `Sign.vue` (single + multisig views),
  `SignAll.vue` (column + expanded row), and `ConnectRequestsTable.vue`
  (column + expanded row); `store/wc.ts` also surfaces a `closeTo` field on its
  transaction summaries.
- **AW-2026-002 (Closed):** wallet-at-rest encryption now uses PBKDF2-SHA256
  (600,000 iterations, Web Crypto) + AES-256-GCM via
  `src/scripts/encoding/walletCrypto.ts` (format `AWEv1.<iter>.<salt>.<iv>.<ct>`).
  Legacy CryptoJS blobs still decrypt for backward compatibility and are
  transparently re-encrypted to the new format on wallet open and on every save.
- **AW-2026-003 (Closed):** the `privateAccounts` console dump was removed, along
  with every other `console.log` in `src/` (repo-wide grep now returns zero).
- **AW-2026-004 (Closed):** `AlgorandAddress.vue` now reveals the full
  untruncated address on tap/click (keyboard-accessible), plus a native `title`
  attribute for hover — usable on mobile.
- **AW-2026-005 (Mitigated):** `store/algod.ts` now cross-checks the node's
  suggested-params `genesisID` against the selected network, and the
  `genesisHash` against the known CAIP-10 prefix from the genesis list, before
  building payment/asset-create transactions. Balance/asset data from the node
  is still trusted (hence Mitigated, not Closed).
- **AW-2026-006 / AW-2026-013 (Closed):** WC1 peer link routed through
  `normalizeUrl()` and all WC peer/proposer links carry
  `rel="noopener noreferrer"`.
- **AW-2026-007 / AW-2026-014 (Closed):** `SignAll.vue`'s rekey-to column now
  actually renders `txn.rekeyTo` with the red error treatment; the WC batch
  table uses the same emphasis.
- **AW-2026-008 (Closed):** WalletConnect `verifyContext` is surfaced in the
  session-proposal table (verified / mismatch / unknown / known-scam badge).
- **AW-2026-009 (Closed):** session approval defaults to the active account only
  (`allAccounts` now defaults to `false`).
- **AW-2026-018 (Closed):** WC transaction detail view shows a mismatch warning
  when the transaction's `genesisID` differs from the active network.
- **AW-2026-019 (Closed):** `getSK` rewritten iteratively with a visited-set
  cycle guard.
- **AW-2026-020 (Closed):** the Export page dev-info JSON now redacts `sk` and
  `hdMnemonic`.
- **AW-2026-023 (Closed):** unused `cryptojs@2.5.3` dependency removed.

Still open after the `ebe2059` audit and the follow-up fix pass above:
AW-2026-010, -011, -012, -015, -016, -017, -021, -022, -024, -026, -028 (Medium/
Low, code-fixable). AW-2026-025 and -027 (High/Low) were fixed in the follow-up
pass. AW-2026-029 through -034 are `Accepted` — outside the wallet's code-level
control by nature (see "Accepted risks outside the wallet's control" above).
