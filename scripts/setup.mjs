// OwnWay one-time setup — run AFTER both EVM aliases have been funded with
// testnet HBAR from the faucet (an HBAR transfer to an ECDSA alias
// auto-creates the account).
//
// Steps:
//   1. Resolve agent + customer account ids from their EVM addresses.
//   2. Persist the ids into the credentials file and state.json.
//   3. Associate the agent and customer accounts with testnet USDC
//      (required before either can receive it).
//   4. Create the HCS ledger topic (agent as operator) and record its id.
//   5. Write the "seed" ledger event (faucet capital is NOT revenue).
//
// Usage: node scripts/setup.mjs

import fs from "node:fs";
import {
  AccountId,
  Client,
  PrivateKey,
  TokenAssociateTransaction,
  TopicCreateTransaction,
} from "@hiero-ledger/sdk";
import {
  PATHS,
  USDC_TOKEN_ID,
  loadCredentials,
  saveState,
} from "../src/config.js";
import { accountByEvmAddress, accountBalances, ledgerWrite } from "../src/hedera.js";

async function resolveAccount(role, creds) {
  const entry = creds[role];
  if (entry.accountId) return entry.accountId;
  const id = await accountByEvmAddress(entry.evmAddress);
  if (!id) {
    throw new Error(
      `${role}: no account found for EVM alias ${entry.evmAddress} — fund it from the testnet faucet first (https://faucet.hedera.com)`,
    );
  }
  entry.accountId = id;
  return id;
}

async function associate(role, accountId, creds) {
  const bal = await accountBalances(accountId);
  if (bal.tokens[USDC_TOKEN_ID] !== undefined) {
    console.log(`${role}: already associated with USDC`);
    return;
  }
  const client = Client.forTestnet().setOperator(
    AccountId.fromString(accountId),
    PrivateKey.fromStringECDSA(creds[role].privateKeyHex),
  );
  try {
    const tx = await new TokenAssociateTransaction()
      .setAccountId(accountId)
      .setTokenIds([USDC_TOKEN_ID])
      .execute(client);
    const receipt = await tx.getReceipt(client);
    console.log(`${role}: USDC association ${receipt.status} (${tx.transactionId})`);
  } finally {
    client.close();
  }
}

async function main() {
  const creds = loadCredentials();
  const agentId = await resolveAccount("agent", creds);
  const customerId = await resolveAccount("customer", creds);
  fs.writeFileSync(PATHS.credentials, JSON.stringify(creds, null, 2), { mode: 0o600 });
  saveState({ agentAccountId: agentId, customerAccountId: customerId });
  console.log("agent account:", agentId, " customer account:", customerId);

  await associate("agent", agentId, creds);
  await associate("customer", customerId, creds);

  const state = JSON.parse(fs.readFileSync(PATHS.state, "utf8"));
  if (!state.topicId) {
    const client = Client.forTestnet().setOperator(
      AccountId.fromString(agentId),
      PrivateKey.fromStringECDSA(creds.agent.privateKeyHex),
    );
    try {
      const tx = await new TopicCreateTransaction()
        .setTopicMemo("OwnWay public ledger — revenue, costs, decisions, trade results")
        .execute(client);
      const receipt = await tx.getReceipt(client);
      const topicId = receipt.topicId.toString();
      saveState({ topicId });
      console.log("HCS ledger topic created:", topicId, `(${tx.transactionId})`);
    } finally {
      client.close();
    }
  } else {
    console.log("HCS topic already exists:", state.topicId);
  }

  const bal = await accountBalances(agentId);
  const seed = await ledgerWrite({
    kind: "seed",
    note: "seed capital from the Hedera testnet faucet — explicitly NOT revenue",
    agentAccountId: agentId,
    hbarTinybar: bal.hbarTinybar,
  });
  console.log("seed event written:", seed.transactionId, "seq", seed.sequenceNumber);
  console.log("setup complete.");
}

main().catch((err) => {
  console.error("setup failed:", err.message || err);
  process.exit(1);
});
