// OwnWay signal service — an x402-gated market-signal API on hedera:testnet.
//
// Ported from the user's live Base x402 server (~/workspace/x402-server):
// same resource-server pattern, with the EVM scheme swapped for
// @x402/hedera's ExactHederaScheme and settlement delegated to the public
// x402.org facilitator (which sponsors the Hedera fee payer).
//
// Routes:
//   GET /signal          PAID (x402, 0.01 testnet USDC) — HBAR/USDC snapshot
//   GET /                public P&L dashboard (reads /api/* + mirror node)
//   GET /menu            public machine-readable service listing for agents
//   GET /api/account     agent account + balances (mirror node)
//   GET /api/ledger      HCS ledger events (mirror node)
//   GET /api/pnl         revenue/cost summary; own-wallet payments excluded
//   GET /openapi.json    discovery document
//   GET /.well-known/x402 discovery document
//   GET /health

import express from "express";
import path from "node:path";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import {
  FACILITATOR_URL,
  HASHSCAN,
  NETWORK,
  PATHS,
  PRICE_ATOMIC,
  PRICE_DISPLAY,
  USDC_DECIMALS,
  USDC_TOKEN_ID,
  loadCredentials,
  loadState,
} from "./config.js";
import { accountBalances, ledgerRead, ledgerWrite, mirror } from "./hedera.js";
import { buildSignal } from "./market.js";

const PORT = Number(process.env.PORT || 4022);
const PUBLIC_BASE_URL = (
  process.env.PUBLIC_BASE_URL || `http://localhost:${PORT}`
).replace(/\/+$/, "");

const creds = loadCredentials();
const state = loadState();
// payTo must be a real 0.0.x account for the facilitator's alias policy.
// Before the account is funded/created we fall back to the EVM alias so the
// 402 challenge can still be issued and inspected (pre-funding mode).
const AGENT_ACCOUNT_ID = state.agentAccountId || creds.agent.accountId || null;
const PAY_TO = AGENT_ACCOUNT_ID || creds.agent.evmAddress;
const CUSTOMER_ACCOUNT_ID = state.customerAccountId || creds.customer.accountId || null;

const DESCRIPTION =
  "HBAR/USDC market snapshot for agent consumption: spot price (SaucerSwap testnet), 6h regime classification, and HBAR/USDC pool stats. One x402 'exact' payment of 0.01 testnet USDC on Hedera per call.";

// ---------------------------------------------------------------------------
// CORS (before the payment middleware, as in the Base server)
// ---------------------------------------------------------------------------
const EXPOSED_HEADERS = ["PAYMENT-REQUIRED", "PAYMENT-RESPONSE"];
const ALLOWED_HEADERS = [
  "Content-Type",
  "Authorization",
  "PAYMENT-SIGNATURE",
  "X-PAYMENT",
  "PAYMENT-REQUIRED",
];
function cors(req, res, next) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Expose-Headers", EXPOSED_HEADERS.join(", "));
  res.setHeader("Access-Control-Allow-Headers", ALLOWED_HEADERS.join(", "));
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
}

// ---------------------------------------------------------------------------
// x402 resource server
// ---------------------------------------------------------------------------
const facilitatorClient = new HTTPFacilitatorClient({ url: FACILITATOR_URL });
const resourceServer = new x402ResourceServer(facilitatorClient).register(
  NETWORK,
  new ExactHederaScheme({
    defaultAssets: {
      [NETWORK]: { asset: USDC_TOKEN_ID, decimals: USDC_DECIMALS },
    },
  }),
);

const routes = {
  "GET /signal": {
    accepts: {
      scheme: "exact",
      price: PRICE_DISPLAY,
      network: NETWORK,
      payTo: PAY_TO,
      maxTimeoutSeconds: 300,
    },
    description: DESCRIPTION,
    mimeType: "application/json",
  },
};

const app = express();
app.use(cors);
app.use(paymentMiddleware(routes, resourceServer));
app.use(express.static(path.join(PATHS.root, "public")));

// ---------------------------------------------------------------------------
// Paid resource
// ---------------------------------------------------------------------------
app.get("/signal", async (req, res) => {
  try {
    const signal = await buildSignal();
    // Book the revenue in the HCS ledger (fire-and-forget; the mirror-node
    // transfer into the agent account is the cross-checkable proof).
    ledgerWrite({
      kind: "revenue",
      source: "x402-signal",
      amountUsdcAtomic: Number(PRICE_ATOMIC),
      asset: USDC_TOKEN_ID,
      note: "signal call settled via x402.org facilitator; payer classified in /api/pnl (own-wallet payments excluded from revenue)",
    }).catch(() => {});
    res.json(signal);
  } catch (err) {
    res.status(502).json({ error: "signal upstream failed", detail: String(err.message || err) });
  }
});

// ---------------------------------------------------------------------------
// Public discovery + dashboard APIs
// ---------------------------------------------------------------------------
app.get("/menu", (req, res) => {
  res.json({
    name: "OwnWay",
    description:
      "Autonomous Hedera agent selling HBAR/USDC market signals per call via x402. Revenue, costs and trading decisions are published to an HCS ledger topic; balances are verifiable on the mirror node.",
    network: NETWORK,
    agentAccount: AGENT_ACCOUNT_ID,
    ledgerTopic: loadState().topicId || null,
    hashscan: AGENT_ACCOUNT_ID ? `${HASHSCAN}/account/${AGENT_ACCOUNT_ID}` : null,
    services: [
      {
        id: "hbar-usdc-signal",
        endpoint: `${PUBLIC_BASE_URL}/signal`,
        method: "GET",
        description: DESCRIPTION,
        payment: {
          protocol: "x402",
          x402Version: 2,
          scheme: "exact",
          network: NETWORK,
          asset: USDC_TOKEN_ID,
          assetName: "USD Coin (Hedera testnet)",
          amount: PRICE_ATOMIC,
          price: PRICE_DISPLAY,
          payTo: PAY_TO,
          facilitator: FACILITATOR_URL,
        },
      },
    ],
    docs: { openapi: `${PUBLIC_BASE_URL}/openapi.json`, wellKnown: `${PUBLIC_BASE_URL}/.well-known/x402` },
  });
});

app.get("/api/account", async (req, res) => {
  if (!AGENT_ACCOUNT_ID) {
    return res.json({
      funded: false,
      evmAddress: creds.agent.evmAddress,
      note: "agent account not created yet — fund the EVM alias via the testnet faucet, then run npm run setup",
    });
  }
  try {
    const bal = await accountBalances(AGENT_ACCOUNT_ID);
    res.json({
      funded: true,
      accountId: AGENT_ACCOUNT_ID,
      hbar: bal.hbarTinybar / 1e8,
      usdc: (bal.tokens[USDC_TOKEN_ID] || 0) / 10 ** USDC_DECIMALS,
      tokens: bal.tokens,
      hashscan: `${HASHSCAN}/account/${AGENT_ACCOUNT_ID}`,
    });
  } catch (err) {
    res.status(502).json({ error: String(err.message || err) });
  }
});

app.get("/api/ledger", async (req, res) => {
  try {
    res.json({ topicId: loadState().topicId || null, events: await ledgerRead() });
  } catch (err) {
    res.status(502).json({ error: String(err.message || err) });
  }
});

/**
 * P&L straight from the mirror node: USDC transfers INTO the agent account,
 * split into external revenue vs own-wallet test payments (the customer's
 * account is ours — per the track rules those never count as revenue).
 */
app.get("/api/pnl", async (req, res) => {
  if (!AGENT_ACCOUNT_ID) return res.json({ funded: false });
  try {
    const data = await mirror(
      `/accounts/${AGENT_ACCOUNT_ID}/transactions?limit=100&order=desc`,
    );
    let externalAtomic = 0;
    let testAtomic = 0;
    let feesTinybar = 0;
    for (const tx of data.transactions || []) {
      for (const tt of tx.token_transfers || []) {
        if (tt.token_id !== USDC_TOKEN_ID) continue;
        if (tt.account === AGENT_ACCOUNT_ID && tt.amount > 0) {
          // Find who sent it: the negative leg of the same token transfer.
          const sender = (tx.token_transfers || []).find(
            (x) => x.token_id === USDC_TOKEN_ID && x.amount < 0,
          )?.account;
          if (sender && CUSTOMER_ACCOUNT_ID && sender === CUSTOMER_ACCOUNT_ID) {
            testAtomic += tt.amount;
          } else if (sender && sender !== AGENT_ACCOUNT_ID) {
            externalAtomic += tt.amount;
          }
        }
      }
      // HBAR fee paid by the agent = its negative HBAR leg beyond transfers;
      // approximated by charged_tx_fee when the agent is the tx fee payer
      // (first account in transfers is the payer on Hedera receipts).
      const payer = tx.transfers?.[0]?.account;
      if (payer === AGENT_ACCOUNT_ID) feesTinybar += tx.transaction_fee || 0;
    }
    res.json({
      accountId: AGENT_ACCOUNT_ID,
      revenueExternalUsdc: externalAtomic / 10 ** USDC_DECIMALS,
      revenueTestUsdc: testAtomic / 10 ** USDC_DECIMALS,
      networkFeesHbar: feesTinybar / 1e8,
      note: "Revenue counts only transfers from accounts other than the builder's own (agent + customer). Fees are mirror-node charged_tx_fee sums for agent-paid transactions.",
    });
  } catch (err) {
    res.status(502).json({ error: String(err.message || err) });
  }
});

app.get("/openapi.json", (req, res) => {
  res.json({
    openapi: "3.0.3",
    info: { title: "OwnWay Market Signal API", version: "0.1.0", description: DESCRIPTION },
    servers: [{ url: PUBLIC_BASE_URL }],
    paths: {
      "/signal": {
        get: {
          operationId: "getSignal",
          summary: "HBAR/USDC market snapshot (paid)",
          description: DESCRIPTION,
          "x-payment-info": {
            protocols: ["x402"],
            x402Version: 2,
            scheme: "exact",
            network: NETWORK,
            asset: USDC_TOKEN_ID,
            price: PRICE_DISPLAY,
            amount: PRICE_ATOMIC,
            payTo: PAY_TO,
            maxTimeoutSeconds: 300,
            paymentRequestHeader: "PAYMENT-SIGNATURE",
            paymentRequiredHeader: "PAYMENT-REQUIRED",
            paymentResponseHeader: "PAYMENT-RESPONSE",
          },
          responses: {
            200: { description: "Paid response: HBAR price, regime, pool stats." },
            402: { description: "Payment Required — PAYMENT-REQUIRED header carries the x402 challenge." },
          },
        },
      },
      "/menu": { get: { operationId: "getMenu", summary: "Public service listing (free)" } },
    },
  });
});

app.get("/.well-known/x402", (req, res) => {
  res.json({
    version: 1,
    resources: [
      {
        resource: `${PUBLIC_BASE_URL}/signal`,
        type: "http",
        method: "GET",
        x402Version: 2,
        accepts: [
          {
            scheme: "exact",
            network: NETWORK,
            amount: PRICE_ATOMIC,
            asset: USDC_TOKEN_ID,
            payTo: PAY_TO,
            maxTimeoutSeconds: 300,
          },
        ],
        description: DESCRIPTION,
        mimeType: "application/json",
      },
    ],
  });
});

app.get("/health", (req, res) => {
  res.json({
    ok: true,
    network: NETWORK,
    agentAccount: AGENT_ACCOUNT_ID,
    payTo: PAY_TO,
    preFunding: !AGENT_ACCOUNT_ID,
    topicId: loadState().topicId || null,
    facilitator: FACILITATOR_URL,
  });
});

export default app;

// Listen only when run directly (`npm start`); on Vercel the platform
// imports the app from api/index.js instead.
import { pathToFileURL } from "node:url";
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  app.listen(PORT, () => {
    console.log(`OwnWay signal service on http://localhost:${PORT}`);
    console.log(`  paid route : GET /signal (${PRICE_DISPLAY} testnet USDC on ${NETWORK})`);
    console.log(`  payTo      : ${PAY_TO}${AGENT_ACCOUNT_ID ? "" : "  (EVM alias — PRE-FUNDING MODE)"}`);
    console.log(`  facilitator: ${FACILITATOR_URL}`);
  });
}
