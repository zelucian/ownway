// Market data for the signal service and the treasury regime gate.
//
// Sources (all public, no keys):
//   - SaucerSwap testnet REST API: WHBAR spot price + HBAR/USDC pool stats.
//   - CoinGecko public API: HBAR/USD price history -> 6h candles -> EMA
//     regime classification (the playbook's regime gate input).

import { SAUCER_API, WHBAR_TOKEN_ID, USDC_TOKEN_ID } from "./config.js";

async function getJson(url) {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

export async function hbarSpot() {
  const t = await getJson(`${SAUCER_API}/tokens/${WHBAR_TOKEN_ID}`);
  return {
    priceUsd: Number(t.priceUsd),
    source: "saucerswap-testnet-api",
    tokenId: WHBAR_TOKEN_ID,
  };
}

/**
 * HBAR/USDC pools on SaucerSwap testnet with live reserves.
 * NOTE (verified 2026-12-04): testnet DEX liquidity sits in community USDC
 * clones (0.0.5449, 0.0.2256364, …), NOT in Circle's testnet USDC
 * 0.0.429274 — the x402 payment asset. Pools are therefore matched by
 * symbol, and each result names the actual token id it trades.
 */
export async function hbarUsdcPools() {
  const pools = await getJson(`${SAUCER_API}/pools`);
  return pools
    .filter((p) => {
      const a = p.tokenA || {};
      const b = p.tokenB || {};
      const pair = [a, b];
      return (
        pair.some((t) => t.id === WHBAR_TOKEN_ID) &&
        pair.some((t) => t.symbol === "USDC") &&
        Number(p.tokenReserveA) > 0
      );
    })
    .map((p) => {
      const usdc = [p.tokenA, p.tokenB].find((t) => t.symbol === "USDC");
      return {
        contractId: p.contractId,
        tokenA: p.tokenA.symbol,
        tokenB: p.tokenB.symbol,
        usdcTokenId: usdc.id,
        paymentAssetPool: usdc.id === USDC_TOKEN_ID,
        reserveA: p.tokenReserveA,
        reserveB: p.tokenReserveB,
        liquidityUsd: Number(p.liquidityUsd) || null,
      };
    })
    .sort((x, y) => Number(y.reserveB) - Number(x.reserveB));
}

/** Aggregate CoinGecko hourly prices into 6h candles (oldest first). */
export async function hbarCandles6h(days = 14) {
  const data = await getJson(
    `https://api.coingecko.com/api/v3/coins/hedera-hashgraph/market_chart?vs_currency=usd&days=${days}`,
  );
  const prices = data.prices || []; // [ms, price]
  const buckets = new Map();
  for (const [ms, price] of prices) {
    const key = Math.floor(ms / (6 * 3600 * 1000));
    const b = buckets.get(key) || { open: price, high: price, low: price, close: price };
    b.high = Math.max(b.high, price);
    b.low = Math.min(b.low, price);
    b.close = price;
    buckets.set(key, b);
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([k, b]) => ({ t: k * 6 * 3600 * 1000, ...b }));
}

function ema(values, period) {
  const k = 2 / (period + 1);
  let out = values[0];
  for (const v of values.slice(1)) out = v * k + out * (1 - k);
  return out;
}

/**
 * Playbook regime gate: classify the 6h regime from EMA20 vs EMA50 and the
 * last close. Downtrend blocks new risk allocation (surplus stays in USDC).
 */
export function classifyRegime(candles) {
  const closes = candles.map((c) => c.close);
  if (closes.length < 50) {
    return { regime: "unknown", reason: "not enough candles", closes: closes.length };
  }
  const e20 = ema(closes.slice(-60), 20);
  const e50 = ema(closes.slice(-60), 50);
  const last = closes[closes.length - 1];
  const prev = closes[closes.length - 2];
  const swingHigh = Math.max(...candles.slice(-30).map((c) => c.high));
  const swingLow = Math.min(...candles.slice(-30).map((c) => c.low));
  let regime = "range";
  if (last < e20 && e20 < e50) regime = "downtrend";
  else if (last > e20 && e20 > e50) regime = "uptrend";
  return {
    regime,
    lastClose: last,
    ema20: e20,
    ema50: e50,
    swingHigh,
    swingLow,
    higherHighLow: last > prev,
    candles: closes.length,
  };
}

/** The paid signal payload: one HBAR/USDC market snapshot. */
export async function buildSignal() {
  const [spot, pools, candles] = await Promise.all([
    hbarSpot(),
    hbarUsdcPools().catch(() => []),
    hbarCandles6h().catch(() => []),
  ]);
  const regime = candles.length ? classifyRegime(candles) : { regime: "unknown" };
  const pool = pools[0] || null;
  return {
    service: "OwnWay market signal",
    network: "hedera:testnet",
    pair: "HBAR/USDC",
    timestamp: new Date().toISOString(),
    hbar: { priceUsd: spot.priceUsd, source: spot.source },
    regime: regime.regime,
    regimeDetail: regime,
    pool,
    poolsFound: pools.length,
  };
}
