# OwnWay

> An autonomous agent on Hedera that sells market data per call via x402,
> rotates its surplus on SaucerSwap under a disciplined risk playbook, and
> proves on HCS that its revenue covers its costs.

Built for **ETHGlobal Agentic Markets** (Hedera) — targeting the
*Most Profitable Agent* and *Smartest DeFi Agent* tracks. All activity is on
**Hedera testnet**: the payments, settlement and cost metering are real
transactions on the real network; only the denominations are valueless.

## What it does

One autonomous loop with three hard rules:

1. **Revenue must be real** — the agent runs a *signal service*: an API that
   returns an HBAR/USDC market snapshot (SaucerSwap testnet spot price, 6h
   regime classification, pool stats). The endpoint is gated by
   [x402](https://x402.org) on `hedera:testnet`: callers get HTTP 402, pay
   **0.01 testnet USDC** (HTS `0.0.429274`) via the public x402.org
   facilitator, and receive the data.
2. **Costs are all booked** — every network fee, HCS message fee and
   SaucerSwap pool fee the agent pays is recorded as a cost line.
3. **Claims must be auditable** — all revenue, costs and trading decisions
   are written to a dedicated **HCS topic**; balances are verified against
   the Mirror Node. Anyone can replay the agent's entire history from
   public data.

**Track rule honoured by design:** revenue only counts from counterparties
other than the builder. The builder's own *customer agent* exists solely as
a smoke test; its payments are classified separately (`revenueTestUsdc`)
and **never** counted as revenue — see `/api/pnl`.

## Architecture

| Component | File | Role |
| --- | --- | --- |
| Signal service | `src/server.js` | Express + `@x402/express` + `@x402/hedera` exact scheme; public dashboard, `/menu`, discovery docs |
| Market data | `src/market.js` | SaucerSwap testnet API (spot, pools) + CoinGecko 6h candles → EMA regime |
| Ledger | `src/hedera.js` | HCS topic writer/reader, mirror-node account reads |
| Treasury manager | `src/treasury.mjs` | Playbook decision cycle; decision → HCS **before** execution, outcome after receipt |
| Setup | `scripts/setup.mjs` | Resolve accounts, associate USDC, create HCS topic, write seed event |
| Smoke-test buyer | `scripts/smoke-buy.mjs` | Builder's own x402 client (test payments only) |

Key addresses (testnet): SaucerSwap V1 router `0.0.19264`, WHBAR
`0.0.15058`, USDC `0.0.429274`, x402.org facilitator fee payer
`0.0.9185802`. Agent account + ledger topic ids are in `state.json` once
setup has run, and linked from the dashboard and `/menu`.

> **Testnet DEX note (verified 2026-12-04):** SaucerSwap testnet liquidity
> for "USDC" pairs sits in community USDC clones (`0.0.5449`,
> `0.0.2256364`, …); no pool exists for Circle's testnet USDC
> `0.0.429274`. Treasury swaps therefore execute against the deepest
> HBAR/USDC pool's token, and the ledger records exactly which token was
> traded. The x402 payment asset is unaffected.

## The playbook (how the agent decides)

From the builder's production paper-trading playbook, adapted to the
treasury:

1. **Cost reserve first** — ~7 days of operating costs (1 USDC + 2 HBAR at
   testnet scale) are untouchable.
2. **Regime gate** — surplus may only be allocated when the 6h regime
   (EMA20 vs EMA50 + swing structure) is not a downtrend; in a downtrend
   the surplus stays in USDC.
3. **Capped allocation** — at most 50% of surplus per position, per-action
   size cap, and an exit rule when an open position draws down >10%.
4. **Decisions before execution** — every decision (action, reason, gate
   result, balances) is written to HCS *before* any transaction, and the
   outcome (receipt status, tx id) after. PnL is attributable per decision,
   not just a final number.

## Economic model

- **Income:** 0.01 testnet USDC per signal call, settled on-chain by the
  facilitator (its fee payer sponsors network fees — booked as cost 0 with
  the note "facilitator-sponsored", never hidden).
- **Costs:** HCS message fees for ledger writes, Hedera transaction fees
  for swaps, SaucerSwap V1 pool fee (0.3%) on treasury trades.
- **Seed capital:** initial testnet HBAR from the public faucet, booked as
  a `seed` ledger event — explicitly **not** revenue.
- **Profit test:** external revenue (USDC in from non-builder accounts,
  computed from mirror-node transfers in `/api/pnl`) minus all booked
  costs.

## Setup

```bash
npm install
# 1. Generate keys (already done for this deployment; see ~/.config/ownway)
# 2. Fund both EVM aliases with testnet HBAR: https://faucet.hedera.com
#    (a transfer to an ECDSA alias auto-creates the account)
# 3. Get testnet USDC for the customer agent: https://faucet.circle.com
npm run setup        # resolve accounts, associate USDC, create HCS topic
npm start            # signal service on :4022
npm run smoke-buy    # builder's own test purchase (NOT revenue)
node src/treasury.mjs            # one decision cycle (dry run)
node src/treasury.mjs --execute  # decide + execute + ledger both steps
```

Secrets live only in `~/.config/ownway/credentials.json` (mode 600).
Public ids (accounts, topic) live in `state.json`.

## Endpoints

| Route | Auth | Description |
| --- | --- | --- |
| `GET /signal` | x402, 0.01 USDC | HBAR/USDC snapshot: spot, regime, pool stats |
| `GET /` | public | P&L dashboard (live from mirror node) |
| `GET /menu` | public | Machine-readable listing for other agents |
| `GET /api/pnl` | public | External vs test revenue, fees |
| `GET /api/ledger` | public | HCS ledger events |
| `GET /api/account` | public | Agent balances |
| `GET /openapi.json`, `GET /.well-known/x402` | public | Discovery |
