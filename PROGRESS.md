# OwnWay — progress log

## 2026-12-04 (build started ~21:15 WIB, user decision: build now, testnet only)

### Verified live / working
- **x402.org facilitator supports `hedera:testnet`** (exact scheme v2, fee
  payer `0.0.9185802`, fees sponsored) — checked `/facilitator/supported`.
- **Signal service runs** (`src/server.js`, port 4022):
  - `GET /signal` returns a correct **HTTP 402** challenge: x402Version 2,
    scheme `exact`, network `hedera:testnet`, amount `10000`, asset
    `0.0.429274`, `extra.feePayer = 0.0.9185802` (pulled from the
    facilitator's /supported automatically).
  - `GET /menu`, `/openapi.json`, `/.well-known/x402`, `/health`, `/`
    (dashboard), `/api/account` all respond.
  - Signal payload verified from live data: HBAR $0.0482 (SaucerSwap
    testnet API), regime **downtrend** (EMA20 0.0504 < EMA50 0.0511, 57
    candles), deepest HBAR/USDC pool `0.0.2661044`.
- **Keys generated** (ECDSA) for agent + customer; stored ONLY in
  `~/.config/ownway/credentials.json` (mode 600).
  - Agent EVM alias: `0x371647baf24283bc62a1b1514015cc8e39660c13`
  - Customer EVM alias: `0xba29051ae534fdc36d87f8edb917320ddeee0fbb`
- **On-chain facts verified via mirror node:** USDC `0.0.429274` = "USD
  Coin", 6 dp; SaucerSwap V1 router `0.0.19264` exists; WHBAR `0.0.15058`.
- **Treasury manager** (`src/treasury.mjs`) implements the full playbook
  cycle (reserve → regime gate → 50% cap → decision-to-HCS-before-execution
  → swap via V1 router → result-to-HCS). Currently exits cleanly with the
  funding blocker message (no account yet).
- **Setup script** (`scripts/setup.mjs`) resolves accounts from aliases,
  associates USDC, creates the HCS topic, writes the seed event. Currently
  fails with the correct faucet instruction (accounts don't exist yet).

### Key discovery
Testnet SaucerSwap "USDC" liquidity is in **community USDC clones**
(`0.0.5449` deepest, also `0.0.2256364`, `0.0.4385062`, `0.0.2202688`) —
**no pool exists for Circle testnet USDC `0.0.429274`**. Treasury swaps
therefore target the deepest pool's token and the ledger records the exact
token traded. The x402 payment asset stays `0.0.429274`.

### BLOCKER (needs the user, ~2 minutes, in their own browser)
Account creation is gated by captchas — cannot be done from this sandbox:
1. **Fund the agent alias** at https://faucet.hedera.com — paste the agent
   EVM address above, solve captcha. A transfer to the alias auto-creates
   the account. (Fund the customer alias the same way.)
2. **Testnet USDC for the customer agent** at https://faucet.circle.com
   (Hedera testnet) so the smoke test can pay.
Then: `npm run setup` → `npm start` → `npm run smoke-buy` →
`node src/treasury.mjs --execute`.

### Not yet done
- HCS topic creation + seed event (blocked on funding).
- End-to-end paid signal call (blocked on funding + customer USDC).
- First treasury swap on testnet (blocked on funding; current regime is
  downtrend, so the first cycle will ledger a `hold-usdc` decision —
  which is itself a valid, auditable playbook decision).
- Public deployment of the service (currently localhost:4022) — needed
  before other teams can buy; the Base predecessor runs on Vercel.
- HCS-14 / ERC-8004 agent identity registration (light extra, Day-3+).
- Directory/UCP listing beyond the self-hosted `/menu`.
- Demo video + ETHGlobal submission (submission handled separately;
  deadline 7 Dec 2026 00:00 WIB).
- Outreach to other teams (NOT sent — needs user approval).

### Update 5 Dec 2026 ~22:45 WIB — faucet retry + sandbox gRPC wall
- Agent alias funded via faucet retry (cloud browser): **10 HBAR received**,
  account auto-created **0.0.11747804** (verified via mirror node).
- Customer alias claim FAILED again — same disbursement error as 4 Dec
  ("Something went wrong — We couldn't complete the disbursement").
- Workaround attempted: `scripts/fund-customer.mjs` (transfer 2 HBAR from
  agent to customer alias) — FAILED at the network layer: Hedera SDK gRPC
  to testnet nodes returns DEADLINE_EXCEEDED (10 attempts). Probes of the
  Hashio JSON-RPC relay, grpc.hedera.com:443 and node :50212 all timed
  out / empty from this sandbox. Only HTTPS web + mirror-node reads work.
  => ALL Hedera-native transaction submission (setup, topic create,
  swaps) is blocked from this VM, not just the transfer. Execution must
  move to a machine with Hedera gRPC access, or the remaining on-chain
  steps stay undone; non-transaction work (public deploy, demo video,
  submission text) can still be finished here.

### Update 6 Dec 2026 ~00:35 WIB — PUBLIC DEPLOYMENT LIVE
- Vercel project "ownway" (prj_YXf6MYPfC3yA7q0xguMYgSUu2WFE, team
  team_KnmCSbQq4gSPNEbGqlYVxMIp) created via the Vercel connector;
  production deployment dpl_57pJgwjD8dadVhMrYsZFgF49sYSM READY.
- **Live URL: https://ownway-zelpe.vercel.app** — SSO protection disabled
  (was walling all routes). Verified live:
  - GET /health → 200 {ok, hedera:testnet, agentAccount 0.0.11747804,
    payTo 0.0.11747804, preFunding:false, topicId:null}
  - GET / → dashboard 200; GET /menu → listing 200
  - GET /api/account → funded:true, 10 HBAR, 0 USDC (live mirror read)
  - GET /signal → HTTP 402 with a well-formed x402 v2 challenge
    (exact, hedera:testnet, 10000 atomic of 0.0.429274, payTo
    0.0.11747804, facilitator feePayer 0.0.9185802). First hit 502'd on a
    facilitator "supported" timeout; retry was a clean 402.
- Deploy method notes: inline base64 `data` files CORRUPT content via
  this connector (first deployment failed: "Invalid JSON content inside
  file vercel.json"); the working route is upload_file per file
  (xNowDigest = sha1) + create_deployment with {file, sha, size} refs.
- Env: OWNVAY_CREDS_JSON set (PUBLIC fields only — no private keys).
  state.json (agentAccountId) is bundled; credentials accountId also
  persisted locally (setup step 1-2 equivalent).
- Known cosmetic nit: the 402 resource.url says http:// (PUBLIC_BASE_URL
  unset). Fix = set PUBLIC_BASE_URL=https://ownway-zelpe.vercel.app and
  redeploy — optional.
- Still blocked (sandbox gRPC wall): USDC association for agent+customer,
  HCS topic creation + seed event, customer account creation (faucet
  rejected it twice; agent→customer transfer impossible from here),
  smoke-buy, first treasury cycle. All code is ready; needs a machine
  with Hedera gRPC access.

## 6 Dec 2026 evening — submission package completed
- GitHub repo created (user verified sign-in by email code): https://github.com/zelucian/ownway — public, code pushed (main, commits 217450b + 3b04544).
- Demo video recorded (narration + live data slides): 1:58, committed as demo.mp4; also in demo-assets/ownway-demo.mp4.
- SUBMISSION-PACKAGE.md updated with repo + video links — paste-ready for the ETHGlobal form.
- REMAINING: ETHGlobal form submission itself (platform Cloudflare-blocked in cloud browser; user submits / takes over). Deadline 7 Dec 2026 00:00 WIB.
