# O2Web3 Trading Bot — Solana Memecoin Copy Trading & Sniper Bot

> An open-source, high-frequency **Solana memecoin trading bot** with automated **copy trading**, a **token sniper bot**, manual **Jupiter swaps**, and a full browser-based dashboard. Built with **Express, React, and SQLite** — no external databases or services required.

**Disclaimer**: Trading cryptocurrencies carries financial risk. This tool is for educational and research purposes. Use at your own risk.

<p align="center">
  <img src="https://img.shields.io/badge/Solana-Memecoin%20Bot-purple.svg" alt="Solana Memecoin Bot"/>
  <img src="https://img.shields.io/badge/Platform-Express%20%2B%20React-blue.svg" alt="Express + React"/>
  <img src="https://img.shields.io/badge/Language-TypeScript-blue.svg" alt="TypeScript"/>
  <img src="https://img.shields.io/badge/Tests-337%20passing-green.svg" alt="337 tests passing"/>
  <img src="https://img.shields.io/badge/License-Private-red.svg" alt="Private license"/>
</p>

## Why O2Web3?

O2Web3 is a **fully automated Solana trading system** that watches smart-money wallets, snipes new memecoin launches, and executes **Jupiter Aggregator swaps** with **Jito MEV protection**. Everything runs locally in a single process with an embedded web dashboard — your private keys stay encrypted in your own database.

---

## Table of Contents

- [Key Features](#key-features)
- [Quick Start](#quick-start)
- [First-Time Setup](#first-time-setup)
- [How It Works](#how-it-works)
- [Commands](#commands)
- [Environment Variables](#environment-variables)
- [Deployment with PM2](#deployment-with-pm2)
- [Data Storage & Security](#data-storage--security)
- [Architecture](#architecture)
- [Platform Fee](#platform-fee)
- [Testing](#testing)
- [FAQ](#faq)
- [License](#license)

---

## Key Features

### 🚀 Copy Trading Bot
Monitor wallet activity in real-time and **automatically buy tokens when tracked wallets buy**, with aggregation thresholds, position sizing, and slippage control.

### 🎯 Token Sniper Bot
Automatically **detect and buy new tokens** from DexScreener boosts and Pump.fun launches, with honeypot detection, take profit/stop loss, and **Jito MEV-protected bundles**.

### 🔄 Jupiter Swaps
Execute **token swaps via the Jupiter Aggregator** for best price routing across Solana DEXes — manual, paper, copy trade, and sniper paths.

### 📊 Full Trading Dashboard
Live positions, PnL analytics, win rate, backtesting, OHLCV candlestick charts, trending Pump.fun tokens, and paper trading — all in one browser UI.

---

## Key Features (Detail)

### Copy Trading
- Aggregate buy signals from tracked wallets within a configurable time window
- Auto-execute when a minimum number of wallets buy the same token
- Per-wallet buy amount tracking with trigger TTL and automatic eviction
- Scan-before-buy honeypot check and WSOL wrapping/unwrapping filtering

### Sniper Bot
- Honeypot detection before buying
- Take profit, stop loss, and trailing stop loss
- Jito MEV-protected bundles with configurable tip
- Multi-wallet rotation
- Buy retry with increasing slippage
- Transaction confirmation polling (up to 30s)
- Circuit breaker on repeated errors
- Token blacklist to avoid re-buying sold tokens

### Wallet Management
- Encrypted private key storage (AES-256-GCM, master password)
- Multi-wallet support with labels and chain tagging
- Wallet scoring (activity, win rate, volume)
- EVM wallet support (ETH, Base, BSC)
- Hardware wallet signing (Ledger)

### Market Data
- Real-time SOL price via Jupiter
- DexScreener token scanner
- OHLCV candlestick charts (1m–1d)
- Trending Pump.fun tokens
- Token pair analytics (gainers, losers, volume)

### Security
- Master password with recovery phrase
- Session expiry (auto-lock after idle)
- SSRF protection (DNS rebinding, private IP blocking)
- Security headers (CSP, HSTS, X-Frame-Options)
- Rate limiting (100/min general, 10/min auth, 5/min swaps)
- TLS support (optional)

---

## Quick Start

**Prerequisites**: Node.js 18+

```bash
git clone https://github.com/pluxcon-softwares/O2Web3_Memecoin_Trading_Bot.git
cd O2Web3_Memecoin_Trading_Bot
npm install
npm run build
npm start
```

The dashboard opens at `http://localhost:3001`.

---

## First-Time Setup

### 1. Set a Master Password

On first load, you'll be prompted to set a master password. This encrypts wallet private keys at rest. **Save the recovery phrase** — it's the only way to regain access if you forget your password.

### 2. Configure RPC

Go to **Settings → RPC & Connection**.

| Setting | Default | Notes |
|---------|---------|-------|
| RPC URLs | `https://api.mainnet-beta.solana.com` | Use Helius, QuickNode, or Triton for production |
| Jito URL | `https://mainnet.block-engine.jito.wtf` | Required for MEV protection |

### 3. Add a Wallet

Go to **Wallets → Add Wallet**. Enter a name, public address, and optionally the private key (base58). The key is encrypted with your master password.

### 4. Start Trading

| Method | Tab | Description |
|--------|-----|-------------|
| Copy Trading | Tracking | Add wallets to track, configure min wallets and position size |
| Sniper | Sniper | Set buy amount and detection settings, then Start |
| Manual Swap | Trade | Enter token address, amount, and execute |

---

## How It Works

O2Web3 listens to Solana mempool and RPC streams for tracked-wallet activity. When a buy is detected, the **copy trading engine** aggregates signals within a time window and triggers the **sniper bot**, which quotes the trade on Jupiter, applies a Jito MEV-protected bundle, and confirms the transaction on-chain. All positions, trades, and settings persist to a local SQLite database with encrypted secrets.

```
Browser ──HTTP/WS──> Express (port 3001) ──> Solana RPC / Mempool
                         │                        │
                         ├── SQLite (sql.js)      ├── Jupiter Aggregator
                         ├── WebSocket ──> UI     ├── Jito Block Engine
                         └── Sniper Bot           ├── DexScreener
                                                  └── Pump.fun
```

---

## Commands

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev mode (Vite HMR + server) |
| `npm run build` | Build renderer + server |
| `npm start` | Production start |
| `npm test` | Run all tests (vitest) |
| `npm run test:watch` | Watch mode |

---

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `NODE_ENV` | `production` | Set to `development` for Vite HMR mode |
| `O2WEB3_DATA_DIR` | `./data` | Database and log storage location |
| `O2WEB3_TLS_CERT` | — | Path to TLS certificate PEM file (optional) |
| `O2WEB3_TLS_KEY` | — | Path to TLS private key PEM file (optional) |

---

## Deployment with PM2

```bash
npm install -g pm2
npm run build

# Start
pm2 start dist/server/server/index.js --name o2web3 --env production

# Manage
pm2 status
pm2 logs o2web3
pm2 restart o2web3
pm2 save
pm2 startup
```

---

## Data Storage & Security

| File | Description |
|------|-------------|
| `data/o2web3.db` | SQLite database (positions, wallets, config) |
| `data/o2web3.db.bak.*` | Automatic backups on each write |
| `data/o2web3.log` | Logs, auto-rotated at 10 MB (keeps 5) |

Private keys are encrypted with AES-256-GCM using your master password. To migrate, copy the entire `data/` directory.

---

## Architecture

Single-process Express server with an embedded React SPA. No external databases or services required. The server is split into 11 domain-specific route modules:

| Module | Purpose |
|--------|---------|
| `auth.ts` | Password setup, login, lock, recovery |
| `wallets.ts` | Wallet CRUD, tracking, smart wallets |
| `trading.ts` | Positions, deploy, swap, paper trade, backtest |
| `sniper.ts` | Sniper bot config, start/stop |
| `config.ts` | Config get/set, RPC management |
| `market.ts` | Stats, price, analytics, charts |
| `notifications.ts` | Discord, Telegram, email alerts |
| `evm.ts` | EVM wallet, balances, send |
| `mev.ts` | MEV config, Jito tips |
| `sidecar.ts` | TX relay, quotes, bundles |
| `rpc.ts` | RPC connect, token subscribe |

---

## Platform Fee

A small platform fee (in basis points) may be deducted on every swap via Jupiter's `platformFeeBps`. The fee is taken in the output token with no separate transaction. It applies to all swap paths (sniper, manual, copy trade, deploy) and is visible in transaction data on Solscan.

---

## Testing

```bash
npm test                    # Run all tests (337 total)
npm run test:watch          # Watch mode
```

- **95 renderer tests** — React components, API client, panels
- **242 main tests** — Database, services, API routes

---

## FAQ

**What is a memecoin trading bot?**
A memecoin trading bot automates buying and selling Solana memecoins — monitoring smart wallets, sniping new token launches, and routing swaps through the Jupiter Aggregator.

**Is O2Web3 free to use?**
The software is private. A small platform fee (in basis points) may apply to each swap via Jupiter's `platformFeeBps`.

**Where are my private keys stored?**
Locally, in your own SQLite database, encrypted with AES-256-GCM under a master password you set. Keys are never sent to any external server.

**Do I need a dedicated RPC?**
For production trading, a dedicated RPC provider (Helius, QuickNode, Triton) is recommended for reliability and faster confirmations.

---

## License

Private — All rights reserved.
