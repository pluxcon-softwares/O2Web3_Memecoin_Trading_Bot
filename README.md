# O2Web3 Trading Bot

High-frequency Solana memecoin copy trading bot with a browser-based UI. Built with Express, React, and SQLite (sql.js WASM).

**Disclaimer**: Trading cryptocurrencies carries financial risk. This tool is for educational and research purposes. Use at your own risk.

---

## Features

### Trading
- **Copy Trading** — Monitor wallet activity in real-time, auto-buy when tracked wallets buy
- **Sniper Bot** — Auto-detect and buy new tokens from DexScreener boosts and Pump.fun
- **Manual Swap** — Direct token swaps via Jupiter Aggregator
- **Paper Trading** — Simulated trading with virtual balance for strategy testing
- **Backtesting** — Replay closed trades to analyze win rate, PnL, and drawdown

### Sniper Bot
- Honeypot detection before buying
- Take profit, stop loss, and trailing stop loss
- Jito MEV-protected bundles
- Multi-wallet rotation
- Buy retry with increasing slippage
- Transaction confirmation polling
- Circuit breaker on repeated errors

### Wallet Management
- Encrypted private key storage (AES-256-GCM)
- Multi-wallet support with labels
- Wallet scoring (activity, win rate, volume)
- EVM wallet support (ETH, Base, BSC)

### Market Data
- Real-time SOL price via Jupiter
- DexScreener token scanner
- OHLCV candlestick charts
- Trending Pump.fun tokens
- Token pair analytics

### Security
- Master password with recovery phrase
- Session expiry (auto-lock after idle)
- SSRF protection (DNS rebinding, private IP blocking)
- Security headers (CSP, HSTS, X-Frame-Options)
- Rate limiting (per-IP: 100 req/min general, 10/min auth, 5/min swap)
- TLS support (optional, via env vars)

---

## Quick Start

**Prerequisites**: Node.js 18+

```bash
git clone https://github.com/YOUR_USERNAME/O2Web3_Trading_Bot.git
cd O2Web3_Trading_Bot
npm install
npm run build
npm start
```

Opens at `http://localhost:3001`.

---

## First-Time Setup

### 1. Set a Password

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

## Running with PM2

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

## Data Storage

| File | Description |
|------|-------------|
| `data/o2web3.db` | SQLite database (positions, wallets, config) |
| `data/o2web3.db.bak.*` | Automatic backups on each write |
| `data/o2web3.log` | Logs, auto-rotated at 10 MB (keeps 5) |

Private keys are encrypted with AES-256-GCM using your master password. To migrate, copy the entire `data/` directory.

---

## Architecture

```
Browser ──HTTP/WS──> Express (port 3001) ──> Solana RPC
                         │                      │
                         ├── SQLite (sql.js)    ├── Jupiter Aggregator
                         ├── WebSocket ──> UI   ├── Jito Block Engine
                         └── 11 Route Modules   ├── DexScreener
                                                └── Pump.fun
```

Single-process Express server with an embedded React SPA. No external databases or services required.

### Route Modules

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

## License

Private — All rights reserved.
