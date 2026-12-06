// OwnWay treasury manager — one decision cycle.
//
// Implements the user's trading playbook on Hedera testnet:
//   1. Cost reserve first: ~7 days of operating costs stay untouchable.
//   2. Regime gate (6h): in a downtrend, surplus stays in USDC — no new risk.
//   3. Allocation cap: at most 50% of surplus into a SaucerSwap V1 position;
//      per-action size cap; exit rule on >10% drawdown of an open position.
//   4. EVERY decision is written to the HCS ledger BEFORE execution, and the
//      outcome is written after the receipt — per-decision PnL attribution.
//
// Usage: node src/treasury.mjs [--execute]   (default is decide-only dry run)

import {
  AccountId,
  ContractExecuteTransaction,
  ContractFunctionParameters,
  Hbar,
} from "@hiero-ledger/sdk";
import {
  PLAYBOOK,
  SAUCER_V1_ROUTER,
  USDC_DECIMALS,
  USDC_TOKEN_ID,
  WHBAR_TOKEN_ID,
  loadState,
} from "./config.js";
import { accountBalances, clientFor, ledgerWrite } from "./hedera.js";
import { classifyRegime, hbarCandles6h, hbarSpot, hbarUsdcPools } from "./market.js";

const EXECUTE = process.argv.includes("--execute");

function routerSwapHbarForUsdc(amountTinybar, minUsdcAtomic, deadlineSec, usdcTokenId) {
  // SaucerSwap V1 router: swapExactHBARForTokens(amountOutMin, path, to, deadline)
  // path = [WHBAR, USDC] as EVM addresses (long-zero form). The USDC leg is
  // the deepest testnet pool's token (see market.js note — testnet DEX
  // liquidity is in community USDC clones, not the x402 payment asset).
  const toEvm = (id) =>
    "0x" + Number(id.split(".")[2]).toString(16).padStart(40, "0");
  return new ContractExecuteTransaction()
    .setContractId(SAUCER_V1_ROUTER)
    .setGas(300_000)
    .setPayableAmount(Hbar.fromTinybars(amountTinybar))
    .setFunction(
      "swapExactHBARForTokens",
      new ContractFunctionParameters()
        .addUint256(minUsdcAtomic)
        .addAddressArray([toEvm(WHBAR_TOKEN_ID), toEvm(usdcTokenId)])
        .addAddress(toEvm(loadState().agentAccountId))
        .addUint256(deadlineSec),
    );
}

async function main() {
  const state = loadState();
  if (!state.agentAccountId) {
    console.log(
      "BLOCKED: agent account not created yet. Fund the agent EVM alias via the testnet faucet, then run: npm run setup",
    );
    process.exit(2);
  }

  const [bal, spot, candles] = await Promise.all([
    accountBalances(state.agentAccountId),
    hbarSpot(),
    hbarCandles6h(),
  ]);
  const regimeInfo = classifyRegime(candles);
  const usdcAtomic = bal.tokens[USDC_TOKEN_ID] || 0;
  const hbarTinybar = bal.hbarTinybar;

  // Surplus = balances above the untouchable cost reserve.
  const surplusUsdc = Math.max(0, usdcAtomic - PLAYBOOK.reserveUsdcAtomic);
  const surplusHbar = Math.max(0, hbarTinybar - PLAYBOOK.reserveHbarTinybar);

  // Position tracking: state.position = { hbarTinybar, entryPriceUsd, openedAt }
  const position = state.position || null;
  let decision;

  if (position) {
    const drawdownPct =
      ((position.entryPriceUsd - spot.priceUsd) / position.entryPriceUsd) * 100;
    if (drawdownPct > PLAYBOOK.drawdownExitPct) {
      decision = {
        action: "exit",
        reason: `position drawdown ${drawdownPct.toFixed(2)}% > ${PLAYBOOK.drawdownExitPct}% exit rule`,
        drawdownPct,
      };
    } else {
      decision = {
        action: "hold",
        reason: `position open, drawdown ${drawdownPct.toFixed(2)}% within tolerance`,
        drawdownPct,
      };
    }
  } else if (regimeInfo.regime === "downtrend") {
    decision = {
      action: "hold-usdc",
      reason: "regime gate: 6h downtrend — surplus stays in USDC, no new long risk",
    };
  } else if (regimeInfo.regime === "uptrend" && surplusHbar > 0) {
    const allocation = Math.min(
      Math.floor((surplusHbar * PLAYBOOK.maxAllocationPct) / 100),
      PLAYBOOK.maxActionHbarTinybar,
    );
    decision = allocation > 0
      ? {
          action: "swap-hbar-to-usdc",
          reason: `regime uptrend; rotate ${(PLAYBOOK.maxAllocationPct)}%-capped surplus HBAR to USDC on SaucerSwap V1`,
          amountTinybar: allocation,
        }
      : { action: "hold", reason: "allocation rounds to zero" };
  } else {
    decision = {
      action: "hold",
      reason: `regime ${regimeInfo.regime} — no playbook setup`,
    };
  }

  const decisionEvent = {
    kind: "decision",
    action: decision.action,
    reason: decision.reason,
    regime: regimeInfo,
    balances: { hbarTinybar, usdcAtomic, surplusHbar, surplusUsdc },
    hbarPriceUsd: spot.priceUsd,
    execute: EXECUTE,
  };
  console.log(JSON.stringify(decisionEvent, null, 2));

  // Rule: the decision hits the ledger BEFORE any execution.
  if (state.topicId) {
    const w = await ledgerWrite(decisionEvent);
    console.log("decision written to HCS:", w.transactionId, "seq", w.sequenceNumber);
    decisionEvent.ledgerTx = w.transactionId;
  } else {
    console.log("WARNING: no HCS topic yet — decision NOT ledgered (run npm run setup).");
  }

  if (!EXECUTE) {
    console.log("dry run (no --execute): no swap submitted.");
    return;
  }
  if (decision.action !== "swap-hbar-to-usdc") {
    console.log(`nothing to execute for action=${decision.action}`);
    return;
  }

  const pools = await hbarUsdcPools().catch(() => []);
  const pool = pools[0] || null;
  if (!pool) {
    const skipped = {
      kind: "trade_result",
      action: decision.action,
      status: "SKIPPED_NO_POOL",
      note: "no live HBAR/USDC pool on SaucerSwap testnet — decision ledgered, no transaction submitted",
      decisionLedgerTx: decisionEvent.ledgerTx || null,
    };
    console.log(JSON.stringify(skipped, null, 2));
    if (state.topicId) await ledgerWrite(skipped);
    return;
  }

  const client = clientFor("agent");
  try {
    const minOut = Math.floor(
      ((decision.amountTinybar / 1e8) * spot.priceUsd * 0.98 * 10 ** USDC_DECIMALS),
    ); // 2% slippage tolerance
    const deadline = Math.floor(Date.now() / 1000) + 600;
    const tx = await routerSwapHbarForUsdc(
      decision.amountTinybar,
      minOut,
      deadline,
      pool.usdcTokenId,
    ).execute(client);
    const receipt = await tx.getReceipt(client);
    const result = {
      kind: "trade_result",
      action: decision.action,
      status: receipt.status.toString(),
      transactionId: tx.transactionId.toString(),
      amountTinybar: decision.amountTinybar,
      minUsdcAtomic: minOut,
      decisionLedgerTx: decisionEvent.ledgerTx || null,
      pool: pool.contractId,
      executionUsdcToken: pool.usdcTokenId,
      note: "SaucerSwap V1 router swapExactHBARForTokens; pool fee 0.3% is a recorded cost of this trade. Execution USDC is the deepest testnet pool's token, which differs from the x402 payment asset 0.0.429274 (no DEX pool exists for it on testnet).",
    };
    console.log(JSON.stringify(result, null, 2));
    if (state.topicId) await ledgerWrite(result);
  } finally {
    client.close();
  }
}

main().catch((err) => {
  console.error("treasury cycle failed:", err.message || err);
  process.exit(1);
});
