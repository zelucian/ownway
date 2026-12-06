// Hedera helpers: SDK client construction, mirror-node reads, and the HCS
// ledger writer. The ledger is the project's public book of record: every
// revenue, cost, decision and trade-result event is one JSON message on a
// single HCS topic, written BEFORE execution for decisions and AFTER the
// receipt for outcomes.

import {
  AccountId,
  Client,
  PrivateKey,
  TopicMessageSubmitTransaction,
} from "@hiero-ledger/sdk";
import { loadCredentials, loadState, MIRROR_NODE } from "./config.js";

export function privateKeyOf(role) {
  const creds = loadCredentials();
  return PrivateKey.fromStringECDSA(creds[role].privateKeyHex);
}

export function clientFor(role) {
  const creds = loadCredentials();
  const entry = creds[role];
  if (!entry.accountId) {
    throw new Error(
      `${role} account id unknown — fund the EVM alias first, then run scripts/setup.mjs`,
    );
  }
  return Client.forTestnet().setOperator(
    AccountId.fromString(entry.accountId),
    privateKeyOf(role),
  );
}

// ---------------------------------------------------------------------------
// Mirror node (public, no key required)
// ---------------------------------------------------------------------------
export async function mirror(pathname) {
  const res = await fetch(`${MIRROR_NODE}/api/v1${pathname}`);
  if (!res.ok) throw new Error(`mirror ${pathname}: HTTP ${res.status}`);
  return res.json();
}

/** Resolve an EVM-address alias to its auto-created account, or null. */
export async function accountByEvmAddress(evmAddress) {
  try {
    const data = await mirror(`/accounts/${evmAddress}`);
    return data?.account || null;
  } catch {
    return null;
  }
}

export async function accountBalances(accountId) {
  const data = await mirror(`/accounts/${accountId}`);
  const tokens = {};
  for (const t of data.balance?.tokens || []) tokens[t.token_id] = t.balance;
  return {
    hbarTinybar: data.balance?.balance ?? 0,
    tokens,
    raw: data,
  };
}

// ---------------------------------------------------------------------------
// HCS ledger
// ---------------------------------------------------------------------------
/**
 * Append one event to the OwnWay ledger topic. Returns the transaction id
 * and the consensus sequence number once the receipt is in.
 * Event shape: { v:1, ts, kind, ... } — kinds: seed, revenue, cost,
 * decision, trade_result, note.
 */
export async function ledgerWrite(event, { role = "agent" } = {}) {
  const state = loadState();
  if (!state.topicId) throw new Error("ledger topic not created yet (state.topicId missing)");
  const client = clientFor(role);
  try {
    const message = JSON.stringify({ v: 1, ts: new Date().toISOString(), ...event });
    const tx = await new TopicMessageSubmitTransaction()
      .setTopicId(state.topicId)
      .setMessage(message)
      .execute(client);
    const receipt = await tx.getReceipt(client);
    return {
      transactionId: tx.transactionId.toString(),
      sequenceNumber: receipt.topicSequenceNumber?.toString(),
      status: receipt.status.toString(),
    };
  } finally {
    client.close();
  }
}

/** Read the full ledger back from the mirror node (newest last). */
export async function ledgerRead(limit = 100) {
  const state = loadState();
  if (!state.topicId) return [];
  const data = await mirror(
    `/topics/${state.topicId}/messages?limit=${limit}&order=asc`,
  );
  return (data.messages || []).map((m) => {
    let event = null;
    try {
      event = JSON.parse(Buffer.from(m.message, "base64").toString("utf8"));
    } catch {
      /* leave null */
    }
    return {
      sequenceNumber: m.sequence_number,
      consensusTimestamp: m.consensus_timestamp,
      event,
    };
  });
}
