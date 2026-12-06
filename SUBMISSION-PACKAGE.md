# OwnWay — Submission Package (draft, prepared 6 Dec 2026 ~17:15 WIB)

Deadline: **7 Dec 2026 00:00 WIB (6 Dec 17:00 UTC)** — ~6h45m from preparation time.
Status at preparation: service LIVE and verified; demo video NOT recorded; ETHGlobal form NOT filled.

## Verified live (6 Dec 2026 17:10 WIB, browser check)
- https://ownway-zelpe.vercel.app/health → `{"ok":true,"network":"hedera:testnet","agentAccount":"0.0.11747804","payTo":"0.0.11747804","preFunding":false,"topicId":null,"facilitator":"https://x402.org/facilitator"}`
- Dashboard renders: "OwnWay — an agent that pays its own way", agent 0.0.11747804, "ledger topic: not created yet", balance **10 HBAR · 0 USDC**, external revenue "–", test revenue "–", network fees "–", Ledger (HCS) "no events yet".
- `/signal` returns a valid x402 v2 402 challenge (0.01 testnet USDC, asset 0.0.429274, payTo 0.0.11747804) — verified 5 Dec.

## Honest gaps — MUST be stated as-is in the submission, not hidden
1. **No external revenue yet.** Zero paying counterparties; no outreach to other teams was sent. The Most Profitable Agent track's core MUST ("revenue from counterparties other than the builder") is therefore NOT met. Lead with the **Smartest DeFi Agent** track; list Profitable as secondary with the mechanism proven but revenue at zero.
2. **No HCS ledger topic yet** (`topicId: null`, "no events yet"). On-chain execution (topic creation, swaps, smoke-buy) is blocked from this VM by the Hedera gRPC wall — all code is ready (`scripts/setup.mjs`, `src/treasury.mjs`), execution needs a machine with Hedera gRPC access.
3. **No treasury execution yet.** The playbook, regime gate and decision-before-execution design are implemented and dry-run clean; no live decision cycle has run.
4. **GitHub repo status UNVERIFIED.** Local dir `~/workspace/hedera-agentic-markets/ownway/` has no git remote; sandbox egress blocked `git ls-remote` checks, so whether `zelucian/ownway` (or similar) exists publicly could NOT be confirmed here. The submission form needs a public repo URL — verify/create the repo before submitting. README is complete (setup, architecture, economic model, decision playbook).

## Submission draft (paste into the ETHGlobal form)

**Project name:** OwnWay
**Tagline:** An autonomous agent on Hedera that sells market data per call via x402, rotates surplus on SaucerSwap under a disciplined risk playbook, and proves on HCS that its revenue covers its costs.
**Tracks:** Smartest DeFi Agent (primary) · Most Profitable Agent (secondary) · Built on Hedera
**Live demo:** https://ownway-zelpe.vercel.app
**Repo:** [PUBLIC GITHUB URL — verify first, see gap 4]
**Demo video:** [LINK — record per script below, ≤5 min]

**Description (suggested):**
OwnWay is an autonomous agent on Hedera testnet built as a small business, not a demo script. It runs a signal service selling HBAR/USDC market snapshots (SaucerSwap spot price, 6h regime, pool stats) at 0.01 testnet USDC per call, gated by x402 exact-scheme payments on hedera:testnet via the public x402.org facilitator. Its treasury manager applies a written risk playbook — cost reserve first, 6h EMA regime gate, max 50% surplus allocation, exit on >10% drawdown — and writes every decision to an HCS topic BEFORE execution, with the outcome after receipt, so PnL is attributable per decision. Balances and revenue are verified against the Mirror Node on a public dashboard; the builder's own smoke-test purchases are classified separately and never counted as revenue.
Honest status at submission: the service is live and the payment challenge, dashboard and playbook are proven end-to-end in code and dry runs; the agent account (0.0.11747804) holds 10 testnet HBAR from the public faucet; external revenue is zero so far (no paying counterparty yet) and on-chain execution steps (HCS topic, first treasury cycle) are implemented but not yet run from our sandbox, which cannot reach Hedera gRPC. Testnet denominations are valueless — what is proven is the mechanism and the accounting.

**What to list under "How it works / architecture":** signal service `src/server.js` (Express + @x402/express + @x402/hedera) · market data `src/market.js` (SaucerSwap testnet API + CoinGecko candles → EMA regime) · ledger `src/hedera.js` (HCS + mirror node) · treasury `src/treasury.mjs` (decision → HCS before execution → swap via SaucerSwap V1 router 0.0.19264) · setup `scripts/setup.mjs` · smoke buyer `scripts/smoke-buy.mjs`.

## Demo video script (≤5 min, record from the live site + terminal)
0:00–0:30 — Hook: dashboard open, "an agent that pays its own way", agent account 0.0.11747804, balance 10 HBAR.
0:30–1:30 — Earn: `GET /signal` → HTTP 402 challenge on screen (0.01 USDC, hedera:testnet, payTo agent); explain x402 exact scheme + facilitator fee payer 0.0.9185802; show `/menu` + `/openapi.json` discovery.
1:30–2:30 — Decide: treasury playbook walkthrough — regime gate (live downtrend → surplus stays in USDC), cost reserve, 50% cap; show `src/treasury.mjs` decision output from a dry-run cycle in terminal.
2:30–3:30 — Audit: dashboard Books section + `/api/pnl` + `/api/ledger`; state plainly: topic not created yet, zero external revenue yet, test purchases excluded from revenue.
3:30–4:30 — Code + honesty: repo/README tour (setup, architecture, economic model); state the sandbox gRPC block and that all on-chain steps are implemented and ready on a machine with Hedera access.
4:30–5:00 — Close: live URL + repo URL on screen; "testnet proves the mechanism and the accounting — the books are public."

## Remaining steps, in order (tonight, before 00:00 WIB)
1. Verify/create public GitHub repo; push `~/workspace/hedera-agentic-markets/ownway/` (README already complete). Needs git push route per AGENTS.md (ssh-proxy) + user approval for push.
2. Record demo video per script above (screen-record live site + terminal dry run; ≤5 min; upload to YouTube unlisted or Loom — whatever the ETHGlobal form accepts).
3. Fill ETHGlobal submission form (likely needs the user's ETHGlobal login — the platform is Cloudflare-blocked in the cloud browser; user may need to submit or take over the browser).
4. Submit before 00:00 WIB; keep a screenshot/confirmation of the submitted form.
