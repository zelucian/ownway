// Smoke-test buyer: the builder's OWN customer agent pays for one signal.
//
// Per the Agentic Markets track rules, payments from the builder's own
// wallets do NOT count as revenue — this client exists only to prove the
// payment rail end-to-end. Its payments are booked as "test" in /api/pnl,
// never as revenue.
//
// Usage: node scripts/smoke-buy.mjs [baseUrl]

import { x402Client, x402HTTPClient } from "@x402/core/client";
import { createClientHederaSigner } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { PrivateKey } from "@hiero-ledger/sdk";
import { NETWORK, loadCredentials, loadState } from "../src/config.js";

const base = process.argv[2] || "http://localhost:4022";

async function main() {
  const creds = loadCredentials();
  const state = loadState();
  const customerId = state.customerAccountId || creds.customer.accountId;
  if (!customerId) {
    console.log("BLOCKED: customer account not created yet — fund its EVM alias, then run npm run setup.");
    process.exit(2);
  }
  const signer = createClientHederaSigner(
    customerId,
    PrivateKey.fromStringECDSA(creds.customer.privateKeyHex),
    { network: NETWORK },
  );
  const client = new x402Client().register(NETWORK, new ExactHederaScheme(signer));
  const http = new x402HTTPClient(client);

  const url = `${base}/signal`;
  let res = await fetch(url);
  console.log("first response:", res.status);
  if (res.status !== 402) {
    console.log(await res.text());
    return;
  }
  const paymentRequired = http.getPaymentRequiredResponse(
    (name) => res.headers.get(name),
    await res.json().catch(() => undefined),
  );
  const payload = await http.createPaymentPayload(paymentRequired);
  const headers = http.encodePaymentSignatureHeader(payload);
  res = await fetch(url, { headers });
  console.log("paid response:", res.status);
  const settle = http.getPaymentSettleResponse((name) => res.headers.get(name));
  console.log("settlement:", JSON.stringify(settle));
  console.log(await res.text());
}

main().catch((err) => {
  console.error("smoke-buy failed:", err.message || err);
  process.exit(1);
});
