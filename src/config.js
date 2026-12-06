// OwnWay configuration.
//
// Secrets live ONLY in ~/.config/ownway/credentials.json (mode 600):
//   { network, agent: { privateKeyHex, evmAddress, accountId },
//     customer: { privateKeyHex, evmAddress, accountId } }
// Public runtime state (account ids, HCS topic id) lives in ./state.json —
// everything in it is visible on the public mirror node anyway.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

export const PATHS = {
  root,
  credentials: path.join(os.homedir(), ".config", "ownway", "credentials.json"),
  state: path.join(root, "state.json"),
};

export const NETWORK = "hedera:testnet";
export const MIRROR_NODE = "https://testnet.mirrornode.hedera.com";
export const HASHSCAN = "https://hashscan.io/testnet";

// Testnet USDC (HTS) — verified on the mirror node: 0.0.429274 "USD Coin", 6 dp.
export const USDC_TOKEN_ID = "0.0.429274";
export const USDC_DECIMALS = 6;

// Signal price: 0.01 USDC per call, in atomic units.
export const PRICE_ATOMIC = "10000";
export const PRICE_DISPLAY = "$0.01";

// x402.org public facilitator (supports hedera:testnet exact, fee sponsored).
export const FACILITATOR_URL =
  process.env.FACILITATOR_URL || "https://x402.org/facilitator";

// SaucerSwap testnet (verified live 2026-12-04).
export const SAUCER_API = "https://test-api.saucerswap.finance";
export const SAUCER_V1_ROUTER = "0.0.19264";
export const WHBAR_TOKEN_ID = "0.0.15058"; // wrapped HBAR, 8 dp

// Treasury playbook parameters (from the user's trading playbook).
export const PLAYBOOK = {
  reserveDays: 7, // keep ~7 days of operating costs untouchable
  reserveUsdcAtomic: 1_000_000, // 1.00 USDC floor reserve (testnet scale)
  reserveHbarTinybar: 200_000_000, // 2 HBAR floor reserve for fees
  maxAllocationPct: 50, // at most 50% of surplus into a position
  maxActionHbarTinybar: 100_000_000, // per-action cap: 1 HBAR (testnet scale)
  drawdownExitPct: 10, // exit a position if it draws down more than this
  poolFeePct: 0.3, // SaucerSwap V1 pool fee
};

export function loadCredentials() {
  try {
    return JSON.parse(fs.readFileSync(PATHS.credentials, "utf8"));
  } catch {
    // Public deployments (Vercel) carry no key file: the platform provides
    // a public-fields-only copy via env (addresses + account ids, NO keys).
    // Key-requiring paths (setup, treasury, ledger writes) stay local-only.
    if (process.env.OWNWAY_CREDS_JSON) return JSON.parse(process.env.OWNWAY_CREDS_JSON);
    throw new Error("credentials not found (no local file, OWNVAY_CREDS_JSON unset)");
  }
}

export function loadState() {
  try {
    return JSON.parse(fs.readFileSync(PATHS.state, "utf8"));
  } catch {
    return {};
  }
}

export function saveState(patch) {
  const next = { ...loadState(), ...patch };
  fs.writeFileSync(PATHS.state, JSON.stringify(next, null, 2));
  return next;
}
