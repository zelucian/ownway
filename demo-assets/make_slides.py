#!/usr/bin/env python3
"""Build 1920x1080 slides for the OwnWay demo video."""
from PIL import Image, ImageDraw, ImageFont

W, H = 1920, 1080
BG = (9, 13, 18)
PANEL = (16, 24, 33)
ACCENT = (45, 212, 191)
TEXT = (226, 232, 240)
MUTED = (148, 163, 184)
AMBER = (251, 191, 36)
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
MONO_B = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
SANS = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
SANS_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def f(path, size):
    return ImageFont.truetype(path, size)


def base(kicker):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 10], fill=ACCENT)
    d.text((90, 56), kicker, font=f(MONO, 30), fill=ACCENT)
    d.text((90, 1000), "OwnWay — ETHGlobal Agentic Markets · Hedera testnet", font=f(MONO, 24), fill=MUTED)
    return img, d


def title(d, text, y=110, size=84):
    d.text((90, y), text, font=f(SANS_B, size), fill=TEXT)


def body(d, lines, y, size=40, gap=16, color=TEXT, font_path=SANS):
    for ln in lines:
        d.text((90, y), ln, font=f(font_path, size), fill=color)
        y += size + gap
    return y


def panel(d, x, y, w, h):
    d.rounded_rectangle([x, y, x + w, y + h], radius=18, fill=PANEL, outline=(38, 54, 72), width=2)


def code_lines(d, lines, x, y, size=30, color=(165, 243, 252), gap=10):
    for ln in lines:
        d.text((x, y), ln, font=f(MONO, size), fill=color)
        y += size + gap
    return y


# ---- Slide 1: hook ----
img, d = base("OW • LIVE ON HEDERA TESTNET")
title(d, "OwnWay", y=120, size=120)
body(d, ["An agent that pays its own way."], y=280, size=48, color=ACCENT)
body(d, [
    "Sells market data per call via x402 · manages its own treasury",
    "under a written risk playbook · keeps its books on HCS.",
], y=360, size=38, color=MUTED)
panel(d, 90, 500, 1740, 300)
code_lines(d, [
    'GET https://ownway-zelpe.vercel.app/health',
    '',
    '{"ok":true, "network":"hedera:testnet",',
    ' "agentAccount":"0.0.11747804", "payTo":"0.0.11747804",',
    ' "preFunding":false, "topicId":null,',
    ' "facilitator":"https://x402.org/facilitator"}',
    '',
    'Mirror node: account 0.0.11747804 · balance 10 HBAR (public faucet)',
], 130, 540)
img.save("slide1.png")

# ---- Slide 2: earn ----
img, d = base("EARN — X402 SIGNAL SERVICE")
title(d, "GET /signal → HTTP 402", size=72)
body(d, ["One product: an HBAR/USD market snapshot.", "Spot price (SaucerSwap testnet) · 6h regime · pool stats."], y=230, size=38, color=MUTED)
panel(d, 90, 380, 1740, 470)
code_lines(d, [
    'Payment-Required (x402 v2, decoded):',
    '',
    '  scheme .... "exact"',
    '  network ... "hedera:testnet"',
    '  amount .... "10000" atomic  =  0.01 testnet USDC',
    '  asset ..... 0.0.429274   (Circle testnet USDC on Hedera)',
    '  payTo ..... 0.0.11747804 (the agent itself)',
    '  feePayer .. 0.0.9185802  (facilitator-sponsored)',
    '',
    'Discovery: /menu and /openapi.json for other agents',
], 130, 420)
img.save("slide2.png")

# ---- Slide 3: decide ----
img, d = base("DECIDE — TREASURY PLAYBOOK")
title(d, "Rules first, then trades", size=72)
body(d, [
    "1. Cost reserve first   2. 6h EMA regime gate",
    "3. Max 50% of surplus allocated   4. Exit on >10% drawdown",
], y=230, size=38, color=MUTED)
panel(d, 90, 370, 1740, 500)
code_lines(d, [
    '$ node src/treasury.mjs        (dry run, today)',
    '',
    '  "action": "hold",',
    '  "reason": "regime range — no playbook setup",',
    '  "regime": {"regime":"range", "lastClose":0.0490,',
    '             "ema20":0.0487, "ema50":0.0501},',
    '  "balances": {"hbar": 10.0, "usdc": 0,',
    '               "surplusHbar": 8.0 above reserve}',
    '',
    '  → no setup, no trade. Surplus stays put.',
], 130, 410)
img.save("slide3.png")

# ---- Slide 4: audit / honesty ----
img, d = base("AUDIT — HCS LEDGER, HONEST BOOKS")
title(d, "Decision first, on the record", size=72)
body(d, [
    "Every decision is written to an HCS topic BEFORE execution,",
    "the outcome after — PnL attributable per decision.",
], y=230, size=38, color=MUTED)
panel(d, 90, 380, 1740, 430)
y = code_lines(d, [
    'STATUS AT SUBMISSION — stated plainly:',
], 130, 420, color=AMBER)
code_lines(d, [
    '  · HCS ledger topic: NOT created yet (topicId: null)',
    '  · External revenue: 0 — no paying counterparty yet',
    '  · Builder smoke-test purchases: classified separately,',
    '    NEVER counted as revenue',
    '  · Dashboard verifies balances against the Mirror Node',
], 130, y + 10)
img.save("slide4.png")

# ---- Slide 5: code ----
img, d = base("CODE — EVERYTHING IN THE REPO")
title(d, "Implemented end to end", size=72)
panel(d, 90, 240, 1740, 430)
code_lines(d, [
    'src/server.js ..... x402 signal service (Express + @x402/hedera)',
    'src/market.js ..... SaucerSwap + CoinGecko → EMA regime',
    'src/hedera.js ..... HCS ledger + Mirror Node reads',
    'src/treasury.mjs .. playbook: reserve → regime gate → 50% cap',
    'scripts/setup.mjs . account/token/topic setup',
    'scripts/smoke-buy.mjs  buyer classified as TEST, not revenue',
], 130, 290)
body(d, [
    "On-chain execution from our sandbox is blocked (Hedera gRPC",
    "unreachable from this network) — topic creation and the first",
    "treasury cycle are implemented and dry-run clean, ready to run",
    "on any machine with normal network access.",
], y=720, size=36, color=AMBER)
img.save("slide5.png")

# ---- Slide 6: close ----
img, d = base("OWNWAY")
title(d, "Testnet money.", y=200, size=96)
title(d, "Real accounting.", y=320, size=96)
body(d, [
    "Live:  ownway-zelpe.vercel.app",
    "Repo:  github.com/zelucian/ownway",
    "",
    "An agent that pays its own way — and can prove it.",
], y=500, size=46, color=ACCENT)
img.save("slide6.png")

print("slides done")
