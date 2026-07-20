# O2Web3 Trading Bot

High-frequency Solana memecoin copy trading bot with a browser-based UI.

**Disclaimer**: Trading cryptocurrencies carries financial risk. This tool is for educational and research purposes. Use at your own risk.

---

## Quick Start

**Prerequisites**: Node.js 18+

```bash
git clone <repo-url>
cd o2web3-trading-bot
npm install
npm run build
npm start
```

Opens at `http://localhost:3001`.

---

## First-Time Setup

### 1. Set a Password

When you first open the app, you'll be prompted to set a master password. This encrypts your wallet private keys at rest. **Save the recovery phrase** — if you forget your password, this is the only way to regain access.

### 2. Configure RPC

Go to **Settings → RPC & Connection**.
- **RPC URL**: Defaults to `https://api.mainnet-beta.solana.com`. For production trading, use a dedicated RPC provider (Helius, QuickNode, Triton) for better reliability.
- **Jito URL**: `https://mainnet.block-engine.jito.wtf` (default). Required for MEV protection and faster transaction confirmation.

### 3. Add a Wallet

Go to **Wallets** → **Add Wallet**.
- Enter a name and the wallet's public address
- Optionally provide the private key (base58 encoded). The key is encrypted with your master password and stored in the local database.
- You can add multiple wallets and label them (e.g., "Trading Main", "Sniper Bot")

### 4. Start Trading

- **Copy Trading** — Go to **Copy** tab, enter wallet addresses to follow, set position size and slippage
- **Sniper** — Go to **Sniper** tab, configure buy amount and token detection settings, then start the bot
- **Manual Swap** — Go to **Trade** tab for direct token swaps via Jupiter

---

## Configuration Reference

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `O2WEB3_PORT` | `3001` | Server port |
| `O2WEB3_DATA_DIR` | `./o2web3_data` | Database and log storage location |
| `NODE_ENV` | `production` | Set to `development` for Vite HMR mode |

### Settings Panel

| Section | Description |
|---------|-------------|
| **RPC & Connection** | Solana RPC endpoints, Jito block engine URL |
| **Sniper Config** | Auto-start, buy amount (USD), slippage, max retries |
| **Copy Config** | Followed wallets, min score, position size, slippage |
| **MEV Config** | Jito tip percentage, tip cap, priority fee |
| **Notification Config** | Webhook URLs for trade alerts |
| **Alert Configs** | Price alerts with channel and target URL |
| **Paper Trading** | Simulated trading with virtual balance |
| **Session** | Inactivity timeout for auto-lock |

### Platform Fee

The bot may deduct a small platform fee (in basis points) on every swap. This fee is:
- Deducted at the protocol level via Jupiter's `platformFeeBps`
- Taken in the output token — no separate transaction
- Applied to all swap paths (sniper, manual, copy trade, deploy)
- Visible in the swap transaction data on Solscan

If you have questions about the fee, contact the distributor.

---

## Data Storage

- **Database**: SQLite (via sql.js WASM) at `$O2WEB3_DATA_DIR/o2web3.db`
- **Backups**: Automatic backups on each write, kept in the same directory (`.bak` files)
- **Logs**: Written to `$O2WEB3_DATA_DIR/o2web3.log`, auto-rotated at 10 MB (keeps 5 rotated files)
- **Encryption**: Private keys encrypted with AES-256-GCM using your master password

To migrate to a new machine, copy the entire data directory and re-install.

---

## Architecture

```
Browser ──HTTP──> Express (port 3001) ──> Solana RPC
                    │                        │
                    ├── SQLite DB            ├── Jupiter API
                    ├── WebSocket ──> UI     ├── Jito Block Engine
                    └── Sniper Bot           └── DexScreener
```

The app is a single-process Express server with an embedded React SPA. No external databases or services required.
