// One-off: fund the customer EVM alias from the agent account so the
// customer account is auto-created (the faucet's disbursement service
// rejected the customer claim twice: 4 Dec and 5 Dec 2026).
// A transfer to an ECDSA alias auto-creates the account on Hedera.
//
// Usage: node scripts/fund-customer.mjs [hbarAmount]   (default 2)

import {
  AccountId,
  Client,
  Hbar,
  PrivateKey,
  TransferTransaction,
} from "@hiero-ledger/sdk";
import { loadCredentials } from "../src/config.js";
import { accountByEvmAddress } from "../src/hedera.js";

async function main() {
  const amount = Number(process.argv[2] || 2);
  const creds = loadCredentials();
  const agentId = await accountByEvmAddress(creds.agent.evmAddress);
  if (!agentId) throw new Error("agent account not found — fund the agent alias first");
  const existing = await accountByEvmAddress(creds.customer.evmAddress);
  if (existing) {
    console.log("customer account already exists:", existing);
    return;
  }
  const client = Client.forTestnet().setOperator(
    AccountId.fromString(agentId),
    PrivateKey.fromStringECDSA(creds.agent.privateKeyHex),
  );
  try {
    const tx = await new TransferTransaction()
      .addHbarTransfer(agentId, Hbar.from(-amount))
      .addHbarTransfer(
        AccountId.fromEvmAddress(0, 0, creds.customer.evmAddress),
        Hbar.from(amount),
      )
      .execute(client);
    const receipt = await tx.getReceipt(client);
    console.log("transfer status:", receipt.status.toString(), "tx:", tx.transactionId.toString());
  } finally {
    client.close();
  }
  const customerId = await accountByEvmAddress(creds.customer.evmAddress);
  console.log("customer account:", customerId);
}

main().catch((err) => {
  console.error("fund-customer failed:", err.message || err);
  process.exit(1);
});
