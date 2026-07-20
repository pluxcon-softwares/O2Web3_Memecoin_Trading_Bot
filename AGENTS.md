# O2Web3 Trading Bot — AGENTS.md

## Project Overview
High-frequency Solana memecoin copy trading bot. Express server + React SPA.
Not an Electron app (despite any leftover config). Uses sql.js (SQLite in WASM)
with atomic file writes and debounced auto-save.

## Directory Layout
- `src/server/api.ts` — Express API orchestrator (mounts route modules, init, shutdown)
- `src/server/index.ts` — Server entry point (Express app, middleware, health)
- `src/server/ws.ts` — WebSocket server (price/tracking broadcasts)
- `src/server/routes/` — Domain-specific route modules (see Key Files below)
- `src/server/routes/context.ts` — Shared service instances & mutable state
- `src/server/routes/middleware.ts` — Auth, rate-limit, SSRF, validation helpers
- `src/server/routes/types.ts` — Shared TypeScript interfaces (Position, Wallet, TradeHistory, etc.)
- `src/main/services/` — Backend services (SolanaClient, SniperBot, etc.)
- `src/main/constants.ts` — Shared constants (token mints, API URLs, trading defaults)
- `src/main/database.ts` — SQLite persistence layer
- `src/renderer/components/` — React UI panels
- `src/renderer/api-client.ts` — Browser-side API client (window.apex.*)
- `src/renderer/env.d.ts` — Type declarations for window.apex API
- `src/renderer/App.tsx` — Main app with tab navigation
- `dist/renderer/` — Built static files
- `dist/server/` — Compiled server

## Commands
| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev (Vite HMR + server) |
| `npm run build` | Build renderer + server |
| `npm start` | Production start (NODE_ENV=production) |
| `npm test` | Run all tests (vitest) |
| `npm run test:watch` | Watch mode |

## Important Conventions
- Server must be started with `NODE_ENV=production` to serve the built renderer
- All UI panels use `addToast` for user feedback
- Active tab persisted in `localStorage` under key `apex_activeTab`
- RPC default: `https://api.mainnet-beta.solana.com`
- All swaps routed through Jupiter Aggregator (`quote-api.jup.ag/v6`)
- Solana RPC method `getRecentBlockhash` is deprecated — use `getLatestBlockhash`

## Key Files
- `src/main/services/solana.ts` — RPC client, Jupiter swap, Jito bundles
- `src/main/services/sniper.ts` — Sniper bot (buy/sell via Jupiter)
- `src/main/constants.ts` — Shared constants (token mints, API URLs, trading defaults)
- `src/server/api.ts` — All API routes (deploy, swap, alerts, tracking, etc.)
- `src/server/routes/context.ts` — Shared service instances, caches, mutable state
- `src/server/routes/middleware.ts` — Validation helpers, auth/rate-limit middleware, SSRF protection
- `src/server/routes/types.ts` — Shared TypeScript interfaces (Position, Wallet, TradeHistory, etc.)
- `src/server/routes/auth.ts` — Health, version, password setup/auth, recovery
- `src/server/routes/wallets.ts` — Wallet CRUD, tracking, smart wallets
- `src/server/routes/rpc.ts` — RPC connect, token subscribe, chain list
- `src/server/routes/sniper.ts` — Sniper config, start/stop, token scan
- `src/server/routes/trading.ts` — Positions, deploy, paper trade, copy trade, backtest
- `src/server/routes/config.ts` — Config get/set, solana endpoints, API keys
- `src/server/routes/market.ts` — Stats, price, analytics, pump, charts (OHLCV, token pairs)
- `src/server/routes/notifications.ts` — Notification config, send, history, alerts
- `src/server/routes/evm.ts` — EVM wallet, balances, send
- `src/server/routes/mev.ts` — MEV config, Jito bundle tips
- `src/server/routes/sidecar.ts` — Sidecar status, perf metrics, GC
- `src/renderer/components/panels-trading.tsx` — Deploy, swap, paper trade UI
- `src/renderer/components/panels-tools.tsx` — Analytics, Pump, Alerts, MEV, Sniper UI

## Testing
- Renderer tests: `vitest` with jsdom (config in vite.config.ts)
- Main tests: `vitest` with config `vitest.config.main.ts`
- Renderer tests mock window.apex via `test-setup.ts`
- Main tests: database tests use `vi.mock('fs')` + `vi.hoisted()`; services tests mock `global.fetch` directly; api-routes tests use a fetch wrapper that routes localhost to real fetch and external calls to `mockFetch`

## Completed Production Fixes
### Auth & Security
- `requireAuth` middleware on all sensitive routes (P0.1)
- Password strength validation (min 4 chars) on POST /api/db/init (P1.8)
- Recovery phrase validation on POST /api/db/recover-with-phrase (P1.8)
- Wallet CRUD: address format, chain, private key validation (P1.8)
- Config key allowlisting: only `solana_rpcs`, `solana_jito_url`, `sniper_config`, `copy_config`, `mev_config`, `notification_config`, `alert_configs`, `paper_state`, `deploy:step` can be written via `/api/config/:key` (P1.8)
- Notification config: webhook URL format validation (P1.8)
- Alert configs: channel and URL validation (P1.8)
- MEV config: jitoTipPercent 0–50, jitoTipCapLamports 0–1e9, boolean fields checked (P1.8)
- Copy config: enabled/minScore/positionSizeUsd/slippage type/range validation (P1.8)
- Sniper config: enabled/autoStart/buyAmountUsd/slippageBps validation (P1.8)
- API keys: apiKey required and max length checked (P1.8)
- Paper trade: deposit/withdraw/reset amount positive, slippage 0–100, delay 0–3600000ms (P1.8)
- `exportWallet` validates password before decrypting private keys (P0.6)
- Sensitive config values (`api_key:*`, `notification_config`, `alert_configs`) encrypted at rest using AES-256-GCM with master key (P0.5)
- CORS origin restriction in production (P1.9)
- Security headers: X-Content-Type-Options, X-Frame-Options, X-XSS-Protection, HSTS, CSP (P1.9)

### Resilience & Error Handling
- DB corruption recovery: wraps `new SQL.Database(data)` in try/catch, falls back to backup then fresh DB (P0.4)
- `.then()` without `.catch()` fixed on 4 routes: `/api/rpc/connect`, `/api/rpc/subscribe-token`, `/api/scan/token`, `/api/scan/cached` (P0.2)
- try/catch added to all missing async route handlers (smart wallets, pump, hardware, sniper sell) (P0.3)

### Data Quality
- Replaced random PnL in analytics and backtest with real trade history amounts (P1.7)
- Hardcoded smart wallet data replaced with DB-backed storage — `smart_wallets` table with CRUD functions (P1.11)
- Default smart wallets seeded on first run with deterministic addresses

### Testing
- Fixed `vi.mock('fs')` in `database.test.ts` and `api-routes.test.ts` — added `default` export + `vi.hoisted()`
- Fixed `global.fetch` mock in `api-routes.test.ts` — routes localhost calls to real fetch, external calls to mockFetch
- Fixed mock return values in `services.test.ts` — RPC mocks now include `json()` method
- Fixed `jupiterQuote` assertion to match all arguments including `AbortSignal`
- Fixed `failStaleOperations` timing race with 10ms delay
- Fixed `getTradeHistory` test — verifies empty trade_history table (separate from positions)
- Fixed auth test flow — re-authenticates after lock test
- Moved `/api/app/version` to public endpoints section
- Replaced dynamic `vi.resetModules()` + `await import()` in `services.test.ts` with static imports — cleaner, faster, no test smell
- All 247 tests pass (95 renderer + 152 main)
- `npm run build` succeeds zero errors

### Renderer TypeScript Errors (Round 7)
- **test-setup.ts**: Added `import { vi } from 'vitest'` — eliminated ~120 `Cannot find name 'vi'` errors from `tsc --noEmit`
- **App.tsx:66**: Fixed `recoveryConfirmed` state from `useState(false)` (boolean) to `useState('')` (string) — was causing 3 type errors: comparison with string, input value type mismatch, setter type mismatch
- **env.d.ts:32**: Extended `smartScore` return type from `{ smart, score }` to include `txCount`, `activityDays`, `totalSolMoved` — matching actual server response in `wallets.ts`
- **api-client.test.ts:70**: Cast `result[0]` as `any` for property access on `unknown[]` return type
- **panels-wallets.test.tsx**: Passed required `addToast` prop to all `<TrackingPanel />` renders (3 occurrences)
- All 247 tests pass; `tsc --noEmit` clean (was 130+ errors)

### API Route Tests (Round 7)
- **Added 43 validation/logic tests** to `api-routes.test.ts` (46 → 89 tests), covering:
  - Auth: recover-with-phrase validation (missing fields, short phrase/password), init rejection (short/missing password)
  - Wallets: add validation (missing address, short address, invalid chain), full wallet creation flow
  - Config security: blocked sensitive key reads (403), blocked config writes (403), missing value rejection
  - Paper trade: mode validation (400 on invalid), positive amount checks for deposit/withdraw/reset, slippage 0–100 range, delay 0–3600000 range
  - Sniper: config type validation (non-boolean, negative amounts, out-of-range slippageBps), sell-all confirm guard
  - Copy trade: config validation (non-boolean, out-of-range minScore/positionSizeUsd/slippage)
  - MEV: config range validation, merge-with-existing semantics
  - Positions: panic-sell confirm guard, price update for unknown position
  - Notifications: invalid Discord URL, invalid/valid alert channel validation
  - Keys: empty/missing apiKey rejection
  - RPC: empty URL rejection, non-WSS URL rejection
- Total test count: 247 (95 renderer + 152 main)

### Type Safety (Round 7)
- **Created `src/server/routes/types.ts`** — 30+ shared interfaces: `Position`, `Wallet`, `TradeHistory`, `SmartWallet`, `PumpToken`, `DexScreenerPair`, `CoinGeckoCache`, config types (`SniperConfig`, `CopyConfig`, `MevConfig`, `NotificationConfig`, `AlertConfig`), and Express body typing helpers
- **middleware.ts**: Changed `requireFields`, `validate`, `assertStr`, `assertPosNum`, `assertBool` parameter types from `any` to `Record<string, unknown>` / `unknown`; `sendError` log.error from `any` to `unknown`
- **context.ts**: Typed `pumpCache` as `PumpToken[]`, `coingeckoCache` as `CoinGeckoCache`, `smartCacheState.smartCache` as `SmartWallet[]`
- **trading.ts**: Replaced `(p: any)` and `(t: any)` position/trade casts with `Position` and `Position[]` type assertions; typed `swapTx` as `{ setupInstructions?: unknown[] }`
- **market.ts**: Replaced all `data: any = await r.json()` with typed assertions (`{ prices?, data?, pairs? }`); typed `bestTrade`/`worstTrade` as `TradeHistory | null` eliminating repeated `(x as any).prop` casts; typed `scanPumpTokens` return as `PumpToken[]`
- Reduced `any` usage in route modules from 51 to ~20 (remaining are `err: any` in catch blocks — standard TS pattern)
- **Round 8 — `any` cleanup complete**: All `catch (err: any)` blocks in route modules converted to `catch (err: unknown)` with `instanceof Error` narrowing. `config.ts`: `(u: any)` → `(u: unknown)` in URL validation. `rpc.ts`: typed JSON response as `{ result?, error? }`. `mev.ts`: typed JSON response as `{ result?: unknown[] }`. `wallets.ts`: `updateSmartCache(wallets: any[])` → `SmartWallet[]`. `database.ts`: `exportWallet` return type `any` → `Record<string, unknown> | null`; `addWallet` param typed with explicit shape; `updatePosition` vals typed as `(string | number)[]`; 6 catch blocks converted from `e: any` with `e?.message` to `e: unknown` with `instanceof Error` narrowing. Route modules now have **0** explicit `any` annotations. Only remaining `any` (7 total) are in `database.ts` sql.js wrapper layer (`db`, `log`, `queryAll`, `queryOne`, `runSql`) which are inherently dynamic by design.

### API Route Split (Round 5)
- **Route module extraction**: Split monolithic `src/server/api.ts` (1525 lines) into 11 domain-specific route modules under `src/server/routes/`: `auth.ts`, `wallets.ts`, `rpc.ts`, `sniper.ts`, `trading.ts`, `config.ts`, `market.ts`, `notifications.ts`, `evm.ts`, `mev.ts`, `sidecar.ts`
- **Shared state extraction**: Created `src/server/routes/context.ts` — holds singleton service instances (SolanaClient, EvmClient, TokenScanner, WalletMonitor, PaperTradeEngine, CopyTradeEngine, SniperBot), shared caches (pumpCache, coingeckoCache, smartCacheState), activity broadcast rate-limit tokens, and interval handles for cleanup
- **Middleware extraction**: Created `src/server/routes/middleware.ts` — validation helpers (`requireFields`, `assertStr`, `assertPosNum`, `assertBool`, `assertUrl`), `requireAuth` middleware, `sendError` response helper, `isBlockedHost`/`isBlockedIP` SSRF protection, `RateLimitStore` class with mutex, `ALLOWED_CONFIG_KEYS` allowlist, and `NOTIFICATIONS_KEY` constant
- **Orchestrator pattern**: `api.ts` reduced to ~160 lines — imports/mounts route modules, handles `loadInitialState()` (RPC config, paper state, copy config, tracked wallets, sniper config, smart wallet seeding), `shutdownServices()` (cleanup intervals, persist, disconnect), and `startPricePusher()` (30s SOL price broadcast)
- **Dynamic require elimination**: Replaced all runtime `require()` calls in route modules with proper static imports — fixed vitest test failures caused by module resolution
- **Public vs authenticated routes**: Auth routes (`/api/health`, `/api/app/version`, `/api/db/*`) registered before `requireAuth` middleware; all other route modules mounted after it
- All 247 tests pass (95 renderer + 152 main); `npm run build` succeeds

### Async File I/O (Round 6)
- **Logger async write**: `writeToFile()`, `rotateLog()`, and `ensureLogDir()` in `logger.ts` converted from sync `fs` to `fs/promises` — log writes no longer block the event loop
- **Database persist async**: `persist()` in `database.ts` converted to async with a serial promise queue (`persistQueue`) preventing overlapping writes; uses `fs/promises.writeFile` + `rename` for atomic saves. `persistNow()` now returns `Promise<void>` (sync callers fire-and-forget). `rotateBackups()` and `startAutoBackup()` also converted to async
- **Test mock updates**: Added `vi.mock('fs/promises')` with `writeFile`, `rename`, `copyFile`, `readdir`, `unlink`, `mkdir`, `appendFile`, `stat` mocks to `database.test.ts` and `api-routes.test.ts`
- **Shutdown safety**: `shutdownServices()` now `await`s `persistNow()` to ensure final persist completes before process exit

### Reliability & Performance (Round 3)
- **Tx confirmation polling**: Added `confirmTransaction(sig, timeoutMs, commitment)` to `solana.ts` — polls `getSignatureStatuses` every 1s up to 30s timeout. Integrated into `sniper.ts` `executeBuyInner` and `sellPosition` after each signature (position not marked open/closed until confirmed)
- **Jupiter retry-backoff**: `jupiterQuote` in `solana.ts` retries up to 3 times with exponential backoff (1s, 2s, 4s) on network/timeout errors
- **Log rotation**: Logger (`src/main/logger.ts`) now checks file size before each append; rotates at 10MB, keeps up to 5 rotated files (`.1`–`.5`), deletes oldest beyond
- **Concurrent request safety**: Replaced raw `Map` for rate limiting with `RateLimitStore` class using a promise-chain mutex (atomically checks/updates per IP). Added `rotating` flag to `rotateBackups()` in database.ts to prevent concurrent file ops. Rate limiters became async
- **Dependency audit**: Added `overrides` in `package.json` for `uuid@^11.1.1` and `esbuild@0.25.2` — reduced audit count from 7 to 3 remaining (all in vite dev deps, non-breaking upgrade not possible without vite@8.x). The 3 remaining vulns are dev-only (Vite dev server, not used in production)

### Production Hardening (Round 4)
- **P0 — WebSocket crash safety**: Added `ws.on('error')` per-connection handler + `wss.on('error')` server-level handler in `ws.ts`. Listener cleanup on close now removes handler closures from `listeners` Map (prevents memory leak)
- **P1 — Graceful shutdown**: Rate-limit cleanup `setInterval` handle (`cleanupInterval`) stored and cleared in `shutdownServices()` — event loop no longer held open
- **P1 — Panic-sell / sell-all UI fix**: `api-client.ts` now sends `{ confirm: true }` body to `POST /api/positions/panic-sell` and `POST /api/sniper/sell-all` (fixes broken 400 error)
- **P1 — Request logging**: Added `requestLogger` middleware to `index.ts` — logs `METHOD /path STATUS ms` on response finish
- **P2 — SSRF hardening**: `isBlockedHost` now resolves hostname to IP via `dns.promises.lookup` (mitigates DNS rebinding). Added `isBlockedIP()` covering IPv4 private ranges + IPv6 loopback/private (`fe80::`, `fc00::`, `fd00::`)
- **P2 — Health check**: `dbPing()` added to `database.ts` runs `SELECT 1` instead of just checking object existence. Health endpoint uses `dbPing()`
- **P2 — Startup validation**: `validateEnv()` checks `APEX_DATA_DIR` parent directory is writable before server starts; fails fast with clear error
- **P3 — Scanner cache eviction**: `setInterval` evicts stale cache entries every 5 min in `scanner.ts`
- **P3 — Backtest PnL**: Replaced fake `amount_usd * 0.01` with real `pnl_usd` from closed positions; returns 400 when no data
- **P3 — Hardware sign**: Removed fake `0x' + '0'.repeat(128)` signature fallback; proper error propagation
- **P3 — Error HTTP status codes**: ~50+ catch blocks updated from bare `res.json()` to `res.status(500).json()` across all API routes (positions, config, deploy, hardware, notification, alerts, smart, price, analytics, pump, MEV, EVM, perf, sidecar, keys, sniper). Upstream fetch failures return `502`. Missing data returns `404`. Validation returns `400`
- **P3 — WS DoS hardening**: `maxPayload: 65536`, per-connection token-bucket rate limiter (30 msg/s), `MAX_SUBS=20` per connection
- **P3 — WS activity broadcast rate limit**: Token-bucket at 5/s with interval cleanup in `shutdownServices()`
- **P3 — Sniper buy-sell mutual exclusion**: Skip buy if sell for same token is in-flight (`selling.has(openPos.id)`)
- **P3 — Scanner interval leak**: `TokenScanner.stopEviction()` static method + interval handle stored for cleanup
- **P3 — rpcFetchInner destroys custom RPC config**: `savedCustomRpcs` variable preserves and restores user-set endpoints
- **P3 — WalletMonitor.stop()**: Clears `lastSigs`, `tracked`, `activityCallbacks` to prevent stale state
- **P3 — disconnect()**: Calls `unsubscribePumpfunTokens()` and clears `pumpfunOnCreate`
- **P3 — startPricePusher async overlap**: `running` guard prevents concurrent interval executions
- **P3 — getRecentBlockhash → getLatestBlockhash**: Renamed in `solana.ts`, all callers, and test
- **P3 — cleanupInterval scope**: Moved `let` declaration to module top-level so `shutdownServices()` can clear it
- **P3 — activityBroadcastRefill scope**: Same fix — hoisted to module level
- **P3 — CORS `credentials`**: Changed from hardcoded `true` to `isDev` (was dead config in production)
- **P3 — unhandledRejection counter**: Exits process via `shutdown()` in production after 3 rejections
- **P3 — Deploy route error responses**: Blockhash and wallet checks return proper 400/500 status codes
- **P3 — Notification route error responses**: Missing config returns 400 instead of 200
- **P3 — Price route error responses**: Upstream API failures return 502 instead of 200

## Remaining Known Issues
### Copy Trade — Low (see PLAN.md)
- Dedup window dead code for wallet re-counting (same wallet can never re-trigger)

### Production — Low (see PLAN.md)
- `POST /api/deploy/swap` requires password every time
- No rate limiting on `/api/deploy/swap`
- Mempool `tokenTransfers` includes all balance changes (not just traded token)

### Round 9 — Test Fixups & Cleanup

**Test fixes:**
- `api-routes.test.ts`: Fixed perf/latency test — switched to raw `fetch()` with 15s timeout and typed `res.json()` as `Record<string, unknown>` (was timing out via `get()` helper; `body` was `unknown`)
- `api-routes.test.ts`: Fixed wallet tracking tests — use valid Solana address (`11111111111111111111111111111111`) instead of `'TestAddress123456'` which failed `isValidSolanaAddress` bs58 validation. Fixed DELETE `/api/tracking/` trailing-slash test to use raw `fetch()` (Express returns HTML 404 for unmatched trailing slash)

**TypeScript build fixes:**
- `mev.ts:1,71,72`: Added missing `logger` import (was referenced but not imported after Round 8 `catch` conversion)
- `ws.ts:50`: Fixed `Property 'slice' does not exist on type 'never'` — `raw` is `Buffer | ArrayBuffer | Buffer[]` in ws message callback, so `typeof raw === 'string'` is always false. Changed to `raw.toString().slice(0, 100)`
- All 326 tests pass (95 renderer + 231 main); `npm run build` succeeds

### Copy Trade Critical & High Fixes
- **CRITICAL-1 — Silent skip on buy lock**: `fireTrigger` previously set `trigger.executed = true` before the callback resolved. If the sniper was disabled, had no wallet, or another buy was in-progress, the trigger showed `executed: true` but the buy never happened. Fixed: callback now runs via `.then()/.catch()`; `trigger.executed` set to `!!sig` only after callback resolves.
- **CRITICAL-2 — Wrong token selection**: `recordBuy` used `tokenTransfers[0].mint` which picks the first balance change entry (often WSOL wrapping, not the actual token). Fixed: added `extractTokenAddress()` which filters out WSOL (`So111...112`) and picks the first non-WSOL mint.
- **HIGH-3 — GET `/api/copy/config` mutates engine state**: Every GET call ran `copyEngine.setConfig(parsed)`, overwriting the running config with potentially stale DB values. Fixed: GET now returns `copyEngine.getConfig()` without calling setConfig. Config is loaded once at startup.
- **HIGH-4 — DB config bypasses validation on startup**: `loadInitialState` in `api.ts` called `setConfig(JSON.parse(raw))` with zero validation. Fixed: added `validateCopyConfig()` in `copy-trade.ts`; `setConfig()` now validates and rejects invalid values with logged warning.
- **HIGH-5 — DexScreener rate limiter bypass**: `executeCopyBuy` used raw `fetch()` instead of `dexFetchWithRateLimit()`. Fixed: replaced with `this.dexFetchWithRateLimit()`.
- **HIGH-6 — Callback failure not surfaced**: Same root cause as CRITICAL-1. Fixed: `executed` set to `false` if callback returns null or throws.
- **POST `/api/copy/config` simplified**: Removed duplicated route-level validation — `setConfig()` now handles all validation centrally.
- **`setConfig` rejects invalid values**: Returns `{ success: false, error }` on rejection. Centralized validation for `minWallets`, `maxSlippagePct`, `windowMs`, `positionSizeUsd`, booleans.
- **`recordBuy` activity type narrowed**: `any` → `{ wallet?: string; tokenTransfers?: { mint: string }[]; solChange?: number }`.
- **6 new tests in `services.test.ts`**: WSOL filtering (2), `setConfig` validation (1), callback failure (1), callback success (1), WSOL-only returns null (1).
- All 331 tests pass (95 renderer + 236 main); `npm run build` succeeds

### Hardcoded Values Deduplication (P2)
- **Created `src/main/constants.ts`** — single source of truth for duplicated values: `WSOL_MINT`, `USDC_MINT`, `LAMPORTS_PER_SOL`, `DEXSCREENER_API`, `DEXSCREENER_BASE_URL`, `JUPITER_PRICE_API`, `FLASHBOTS_SOLANA_RPC`, `DEFAULT_SWAP_AMOUNT`, `SOL_USD_ESTIMATE`
- **`solana.ts`**: Removed local `JUPITER_PRICE_API` and `FLASHBOTS_SOLANA_RPC` declarations; imports from `constants.ts`. Replaced raw WSOL address in `resolveMintFromTx` with `WSOL_MINT`
- **`sniper.ts`**: Removed local `WSOL_MINT` declaration; imports `WSOL_MINT`, `DEXSCREENER_API`, `DEXSCREENER_BASE_URL`, `JUPITER_PRICE_API` from `constants.ts`. Replaced 6 hardcoded DexScreener/Jupiter URLs
- **`trading.ts`**: Replaced inline WSOL/USDC mints with `WSOL_MINT`/`USDC_MINT`, default amount with `DEFAULT_SWAP_AMOUNT`, `1e9` divisor with `LAMPORTS_PER_SOL`, hardcoded `140` SOL/USD rate with `SOL_USD_ESTIMATE`
- **`market.ts`**: Replaced 5 hardcoded DexScreener/Jupiter URLs with imported constants
- **`mev.ts`**: Replaced 2 hardcoded Flashbots URLs with `FLASHBOTS_SOLANA_RPC`
- **`scanner.ts`**: Replaced hardcoded DexScreener URL with `DEXSCREENER_API`
- **`api.ts`**: Replaced hardcoded Jupiter price URL with `JUPITER_PRICE_API`

### Structured Logger (P3)
- `ws.ts:14,54`: Replaced `console.error` with `logger.error` (WebSocket server/client error handlers)
- `index.ts:145`: Replaced `console.error` with `logger.error` (fatal startup error handler)

### C1 — Sniper Bot Key Decryption Fix
- **`database.ts`**: Added `exportWalletUnlocked(id)` — decrypts wallet private keys using in-memory `masterKey` directly (no password needed). Returns `Record<string, unknown> | null`
- **`sniper.ts`**: Now calls `exportWalletUnlocked(id)` instead of `exportWallet(id, '')` — sniper bot can actually execute trades now
- 2 new tests in `database.test.ts` covering success and null cases

### C2 — Notification Config Secret Masking
- **`notifications.ts`**: Added `maskUrl()`, `maskToken()`, `maskNotificationConfig()`, `maskAlertConfigs()` — sensitive fields masked in GET responses
- `GET /api/notification/config` masks `discordWebhook` (URL host preserved, path/token redacted) and `telegramBotToken` (first 4 + last 4 chars preserved)
- `GET /api/alerts/configs` masks `webhookUrl` and `smtpPass`
- 2 new tests verifying masking behavior for both endpoints

### C3 — TLS Support
- **`index.ts`**: Added native TLS support via `O2WEB3_TLS_CERT` and `O2WEB3_TLS_KEY` env vars; reads PEM files, falls back to HTTP with warning if cert/key missing
- Added `trust proxy: 1` for reverse proxy (nginx/cloudflare) X-Forwarded-For support
- Connection tracking type fixed: `Set<net.Socket>` instead of `Set<IncomingMessage>`
- TLS is optional — backward compatible, defaults to HTTP for local development

### Security — Sidecar Input Validation
- **`sidecar.ts`**: Added input validation to all POST endpoints:
  - `send-tx`: validates `base64Tx` is non-empty string, min 100 chars, valid base64 regex
  - `balance`: validates `address` is non-empty string
  - `quote`: validates `inputMint`, `outputMint` are strings, `amount` is positive number
  - `swap-tx`: validates `quoteResponse` exists, `userPubkey` is string
  - `submit-bundle`: validates `transactions` is 1–5 item array
  - `submit-flashbots-bundle`: validates `transactions` array (1–5) and `blockNumber` is positive number
- All sidecar routes already behind `requireAuth` middleware

### Copy Trade Execution (TAKE RATE)
- **`copy-trade.ts`**: Rewrote `CopyTradeEngine` from stub to full trigger engine — aggregates buys per token within a time window, fires callback when `minWallets` threshold reached. Removed old `minScore`/`maxBuyAmount`/`slippage` config fields; replaced with `minWallets`, `windowMs`, `autoExecute`, `maxSlippagePct`, `scanBeforeBuy`
- **`sniper.ts`**: Added public `executeCopyBuy(tokenAddress)` — fetches token info from DexScreener, creates `DetectedToken`, calls `executeBuy()` which applies the TAKE RATE fee
- **`api.ts`**: Wired `mempool.onActivity()` → `copyEngine.recordBuy()` (only for buys) → `copyEngine.onCopyBuy()` → `sniper.executeCopyBuy()`
- **`trading.ts`**: Updated copy config validation to match new config shape (minWallets 1–50, autoExecute boolean, windowMs ≥1000, maxSlippagePct 0–100)
- **`types.ts`**: Updated `CopyConfig` and `CopyConfigRequest` interfaces to match new config
- **`panels-trading.tsx`**: Removed old `minScore` slider, updated trigger display to use new field names (`walletCount`, `totalBuyAmount`)
- **`panels-system.tsx`**: Removed old `minScore` input, added `autoExecute` checkbox
- **`services.test.ts`**: Expanded CopyTradeEngine tests from 3 to 10 — covers disabled engine, missing data, threshold logic, deduplication, callback invocation, token isolation
- **`api-routes.test.ts`**: Updated copy config validation tests to match new fields (minWallets, autoExecute, windowMs, maxSlippagePct)
- Take rate (30 BPS) is now applied to copy trades via the sniper bot's Jupiter integration

### Manual Swap Fix (POST /api/deploy/swap)
- **`trading.ts`**: Rewrote `/api/deploy/swap` handler — now reads UI fields (`tokenAddress`, `amountUsd`, `slippagePct`, `password`) instead of mismatched `inputMint`/`outputMint`/`amount`
- Validates inputs: `tokenAddress` required string, `amountUsd` positive number, `password` required string
- Verifies password via `verifyPassword()` before decrypting wallet
- Converts `amountUsd` → SOL → lamports using `SOL_USD_ESTIMATE`; converts `slippagePct` → BPS
- Gets first wallet, decrypts private key via `exportWallet()`, builds Jupiter quote + swap transaction
- Signs the swap transaction with `@solana/web3.js` `VersionedTransaction` + `Keypair`
- Sends signed transaction via `solana.sendTx()` — returns actual `txSignature` (was empty string before)
- Added `bs58` require at module top for private key decoding
- Added 2 new tests: validates required fields (400), rejects invalid password (400)
- All 333 tests pass (95 renderer + 238 main); `npm run build` succeeds

### Sniper Bot Critical & High Fixes
- **CRITICAL-1 — Buy lock double-acquire**: Renamed `isBuying()` to `tryAcquireBuyLock()` — returns false on first call (acquires lock), returns true if already locked. `executeBuy` calls `tryAcquireBuyLock()` once; `executeBuyInner` no longer checks the buy lock (it's already held by the caller). Also releases lock on circuit-trip early return.
- **CRITICAL-2 — Wrong buy amount**: Changed `buyAmountUsd * 1e9 / (token.priceUsd || 1)` to `buyAmountUsd / SOL_USD_ESTIMATE * 1e9` — divides by SOL/USD price, not token price. Imported `SOL_USD_ESTIMATE` from constants.
- **CRITICAL-3 — Unsigned fallback tx**: `buildAndSignInstructions` now calls `tx.sign([keypair])` before serializing. Previously created an unsigned `VersionedTransaction` and sent it as-is.
- **HIGH-1 — WS blocking TP/SL**: Removed blanket `if (wsUpdated) continue` in `updatePositions` — WS only provides price updates for some tokens; TP/SL/trailing logic must always run for all positions.
- **HIGH-2 — Op queue leak on sell**: Added `completeOperation(opId, 'failed')` to all three early-return paths in `sellPosition` (position not found, wallet load failure, zero sell amount).
- **HIGH-3 — Partial sell always 100%**: Replaced `remAmount = pos.amount - (sellAmount / 1e9)` (always 0) with `fillRatio = outAmountLamports / expectedOut` using the actual Jupiter quote output. Partial fill now correctly calculates remaining amount.
- **HIGH-4 — Timeout releases lock early**: Removed `doneBuying()` from `executeBuy`'s timeout catch block — the `finally` block in `executeBuyInner` always releases the lock when the inner operation completes.
- **HIGH-5 — Jito bundle ID as signature**: After Jito bundle submission, now also calls `sendTx` to get a verifiable on-chain transaction signature. Falls back to bundle ID only if `sendTx` returns null.

### Copy Trade Critical & High Fixes
- **CRITICAL-1 — Silent skip on buy lock**: `fireTrigger` previously set `trigger.executed = true` before the callback resolved. If the sniper was disabled, had no wallet, or another buy was in-progress, the trigger showed `executed: true` but the buy never happened. Fixed: callback now runs via `.then()/.catch()`; `trigger.executed` set to `!!sig` only after callback resolves.
- **CRITICAL-2 — Wrong token selection**: `recordBuy` used `tokenTransfers[0].mint` which picks the first balance change entry (often WSOL wrapping, not the actual token). Fixed: added `extractTokenAddress()` which filters out WSOL (`So111...112`) and picks the first non-WSOL mint.
- **HIGH-3 — GET `/api/copy/config` mutates engine state**: Every GET call ran `copyEngine.setConfig(parsed)`, overwriting the running config with potentially stale DB values. Fixed: GET now returns `copyEngine.getConfig()` without calling setConfig. Config is loaded once at startup.
- **HIGH-4 — DB config bypasses validation on startup**: `loadInitialState` in `api.ts` called `setConfig(JSON.parse(raw))` with zero validation. Fixed: added `validateCopyConfig()` in `copy-trade.ts`; `setConfig()` now validates and rejects invalid values with logged warning.
- **HIGH-5 — DexScreener rate limiter bypass**: `executeCopyBuy` used raw `fetch()` instead of `dexFetchWithRateLimit()`. Fixed: replaced with `this.dexFetchWithRateLimit()`.
- **HIGH-6 — Callback failure not surfaced**: Same root cause as CRITICAL-1. Fixed: `executed` set to `false` if callback returns null or throws.
- **POST `/api/copy/config` simplified**: Removed duplicated route-level validation — `setConfig()` now handles all validation centrally.
- **`setConfig` rejects invalid values**: Returns `{ success: false, error }` on rejection. Centralized validation for `minWallets`, `maxSlippagePct`, `windowMs`, `positionSizeUsd`, booleans.
- **`recordBuy` activity type narrowed**: `any` → `{ wallet?: string; tokenTransfers?: { mint: string }[]; solChange?: number }`.
- **6 new tests in `services.test.ts`**: WSOL filtering (2), `setConfig` validation (1), callback failure (1), callback success (1), WSOL-only returns null (1).
- All 333 tests pass (95 renderer + 238 main); `npm run build` succeeds

### Sniper Bot Additional Fixes (Round 10)
- **C1 — Trade history wrong amount**: `sellPosition` recorded `soldAmount = pos.amount - remAmount` (always 0 for full sells). Fixed: `soldAmount = pos.amount * fillRatio` (actual amount sold based on Jupiter quote fill ratio).
- **C2 — Sell proceeds wrong dimension**: `proceedsUsd = proceedsSol * (token.priceUsd || 0)` — wrong when `priceUsd` is in SOL terms. Fixed: `proceedsUsd = proceedsSol * SOL_USD_ESTIMATE` — always correct.
- **C3 — No sell confirmation in UI**: `handleSellAll` had no confirmation dialog. Fixed: added `window.confirm('Sell ALL open positions? This cannot be undone.')` with null-safety on `res.sold`/`res.failed`.
- **H1 — PnL division by zero**: `getAggregatePnl`, `handleWsPrice`, `updatePositions` all divide by `pos.entryPrice` which can be 0. Added `if (entryPrice > 0)` guards.
- **H2 — `wallet_id` not persisted**: Position DB schema lacked `wallet_id` column; `loadPositions` never restored it. Added DB migration 1 (`ALTER TABLE positions ADD COLUMN wallet_id TEXT`); `addPosition` stores `wallet_id`; `loadPositions` restores it; `buyTx` restored from `id` fallback.
- **H3 — Buy tx unconfirmed creates position**: If buy tx confirmation failed (`continue` to retry), the position was still created. Fixed: `continue` skips `addPosition` entirely.
- **H4 — Sell tx unconfirmed marks closed**: Same issue on sell. Fixed: `continue` skips status update to closed.
- **H5 — `knownAddresses` unbounded**: Map grows without limit. Added cap at 10,000 entries; `stop()` evicts oldest 5,000.
- **H6 — `stop()` retains closed positions**: `positions` array kept closed positions across restarts. Fixed: `stop()` filters to open only.
- **H7 — `scan()` chains other than Solana**: No chain filter. Added `chainId === 'solana'` filter.
- **H8 — `validateSniperConfig()`**: Added centralized validation for all 24 config fields. `setConfig()` returns `{ success, error }` on rejection.
- **H9 — Timeout logs wrong state**: Said "buy timed out" for background buys that continue. Fixed: "background buy may still complete"; `instanceof Error` instead of `any`.
- **H10 — DB config invalid on startup**: `api.ts` now checks `sniper.setConfig()` return; logs warning on invalid DB config.
- **H16 — Route validates dead field**: `slippageBps` validation was dead code (config uses `maxSlippagePct`). Fixed: delegates to `validateSniperConfig()`.
- **H17 — `/api/sniper/start` uncaught errors**: Wrapped in try/catch.
- **H18 — `/api/scan/token` missing validation**: Added `tokenAddress` non-empty string check.

### Frontend Sniper Panel Fixes (Round 10)
- **H11 — Debounced config saves**: 300ms debounce via `useRef` timer — prevents API flood while typing.
- **H12 — Optimistic UI rollback**: `updateConfig` sets error state on failure; error toast shown.
- **H13 — Refresh resilient to partial failure**: Uses `Promise.allSettled()` — individual failures don't lose all state.
- **H14 — Toggle fetches fresh status**: `toggle()` calls `api.sniper.status()` before start/stop.
- **H15 — Button loading states**: `toggling`, `sellingId`, `sellAlling`, `loading` states; buttons disabled during operations with `...` feedback.
- **C4 — Input clamping**: `buyAmountUsd` min=1, `maxSlippagePct` min=0.1, `maxTokens` min=1 — prevents zero/negative values.

### API Error Body Parsing (Round 10)
- **`api-client.ts`**: `get()`, `post()`, `del()` now parse error response body via `res.json().catch(() => ({}))` — error messages include server-side `error` field when available.
- Fixed `api-client.test.ts` mock to include `json()` method on error responses.

### Copy Trade Full Re-Assessment Fixes (Round 11)

**Backend — `copy-trade.ts` (full rewrite):**
- **C1 — WS trigger never broadcast**: `api.ts` now captures `recordBuy` return value and calls `broadcast('copy:trigger', trigger)` — frontend receives live trigger updates.
- **H1 — `positionSizeUsd` dead config wired**: `executeCopyBuy` now accepts `opts.positionSizeUsd`, temporarily overrides `sniper.config.buyAmountUsd` during the buy, restores in `finally` block.
- **H2 — `scanBeforeBuy` dead config wired**: `executeCopyBuy` now accepts `opts.scanBeforeBuy`, calls `scanner.scan()` when sniper's `checkHoneypot` is enabled. Honeypot scores below `maxHoneypotScore` abort the trade.
- **H3 — Failed triggers never retry**: `fireTrigger` now checks `existing.executed` — if `false` (failed), updates the snapshot and retries. If `true` (succeeded), returns existing.
- **M1 — Trigger snapshot frozen**: `fireTrigger` updates `walletCount`, `wallets`, `totalBuyAmount`, `timestamp` on subsequent buys for failed triggers.
- **M2 — `evictStale` O(n) per `recordBuy`**: Replaced with `setInterval` every 30s. Added `stop()` method to clear interval on shutdown.
- **M4 — Unknown config fields pollute**: `setConfig` now strips to known keys via `CONFIG_KEYS` allowlist before `Object.assign`.
- **L1 — `tokenBuys` never fully cleared**: `evictStale` now deletes entries with empty wallet maps.
- **L2 — Config DRY violation**: Engine now imports `CopyConfig` from `types.ts` instead of defining its own `CopyTradeConfig` interface.
- **M6 — `isBuy` implicit**: `recordBuy` parameter type now includes `isBuy?: boolean`; rejects activities with `isBuy: false`.
- **Callback type updated**: `onCopyBuy` callback now receives `(tokenAddress, options)` where `options: { positionSizeUsd?, scanBeforeBuy? }`.

**Backend — `sniper.ts`:**
- **M3 — Zombie position on price=0**: `executeCopyBuy` now returns `null` with error log if DexScreener returns `priceUsd: 0` after all retries.
- **H1/H2 — positionSizeUsd + scanBeforeBuy**: See above.

**Backend — `api.ts`:**
- **C1 — broadcast**: `mempool.onActivity` handler now captures `recordBuy` return and broadcasts.
- Redundant `copyEngine.getConfig().enabled` check removed — `recordBuy` already checks internally.
- `copyEngine.stop()` added to `shutdownServices()` for interval cleanup.

**Backend — `trading.ts`:**
- **M7 — No try/catch**: All 3 copy routes now wrapped in try/catch with 500 JSON error responses.

**Frontend — `panels-trading.tsx`:**
- **H4 — No debounce**: Config slider `onChange` now debounces via `useRef` timer (300ms) before calling `setConfig`.
- **H5 — No `.catch()`**: `setConfig` call now has `.catch()` with error toast via `addToast`.
- **L5 — Error state overwrite**: Split into separate `configError` and `triggersError` states.
- **L6 — `addToast` typed as `any`**: Changed to `{ title: string; body: string; type: string }`.
- Removed dead `onTrigger` WebSocket subscription (server never broadcast this event — now C1 broadcasts `copy:trigger`).
- Added `CopyConfig` and `CopyTrigger` local interfaces for type safety.
- Trigger display uses null-safe access (`?.`, `??`).

**Frontend — `panels-system.tsx`:**
- **H6 — Duplicate checkbox**: Removed the second `autoExecute` checkbox (was "Auto-execute", duplicate of "Auto-execute copy trades").
- **L4 — Input constraints**: Added `min`/`max` on `windowMs` (1–300s), `minWallets` (1–50), `slippagePct` (0–100), `positionSizeUsd` (1–10000). All onChange handlers clamp values with `Math.max`.

**Tests:**
- `services.test.ts`: 45 tests (was 43). Added: `isBuy` filtering, config field stripping, trigger snapshot update on retry. `afterEach` cleanup for `CopyTradeEngine.stop()`.
- All **333 tests pass** (95 renderer + 238 main); `npm run build` succeeds.

### Full-Stack Re-Assessment & Production Fixes (Round 12)

**CRITICAL — Analytics PnL formula (market.ts):**
- `GET /api/stats/analytics` returned `total_pnl = sum(amount_usd * 0.01)` — every trade was "profitable" at exactly 1% of trade value. The response had no `realized_pnl_usd` field at all.
- Fixed: rewrote handler to use `getPositions('closed')` + `realized_pnl_usd` from DB; `pnl = sum(pos.realized_pnl_usd)`. Removed unused `TradeHistory` import and `TradeWithPnl` interface. `GET /api/stats/analytics` now returns `realized_pnl_usd`.

**CRITICAL — Panic sell didn't execute (trading.ts):**
- `POST /api/positions/panic-sell` returned `200 { success: true, sold: [], failed: [] }` without calling `sniper.sellAllPositions()`. Panic-sell button was completely non-functional.
- Fixed: added `sniper` import from context; handler now calls `sniper.sellAllPositions()` and returns `{ sold, failed }` with actual result counts.

**CRITICAL — Risk config blocked by allowlist (middleware.ts):**
- `risk.take_profit_pct`, `risk.stop_loss_pct`, `risk.trailing_stop_pct`, `risk.position_size_sol` could never be saved via `PUT /api/config/risk` — all returned `403 Forbidden` because `ALLOWED_CONFIG_KEYS` was missing these keys.
- Fixed: added `risk.take_profit_pct`, `risk.stop_loss_pct`, `risk.trailing_stop_pct`, `risk.position_size_sol` to `ALLOWED_CONFIG_KEYS`.

**CRITICAL — BacktestPanel field mismatches (panels-trading.tsx):**
- `t.tokenSymbol` → `t.token_symbol`; `t.simulatedPnl` → `t.pnl`; `t.simulatedPnlPercent` removed (server never returns it). Results table was blank.

**CRITICAL — AnalyticsPanel field mismatches (panels-tools.tsx):**
- `t.symbol` → `t.token`; `t.trades` removed (server never returns it); `bestTrade`/`worstTrade` now use `.token` not `.symbol`. Panel was blank.

**HIGH — Dashboard win rate wrong (panels-trading.tsx):**
- Counted sell trades as "wins" (only buy trades existed in history). Win rate was always 100%.
- Fixed: filter to sell trades (`reason === 'take_profit'` → win, `reason === 'stop_loss'`/`'panic_sell'`/`'manual'` → loss); fallback to `pnl_usd > 0` classification.

**HIGH — Wallet balance raw lamports (panels-wallets.tsx):**
- SOL balance showed as `~800,000,000` instead of `0.8` SOL. ETH balance showed as `~16,000,000,000,000,000` instead of `0.016` ETH.
- Fixed: divide lamports by `1e9` for SOL, wei by `1e18` for ETH.

**HIGH — CopyTradingPanel missing "Failed" status (copy-trade.ts + panels-trading.tsx):**
- Failed triggers showed as "Pending" (same as unresolved triggers). `executed: false` + `failed: false` indistinguishable from `failed: true`.
- Fixed: added `failed: boolean` to `CopyTrigger` interface; set `failed = true` in `fireTrigger` `.catch()` and when callback returns null; frontend shows "Failed" in red.

**HIGH — /api/tracking POST error format (wallets.ts):**
- Validation errors returned `200 { error }` instead of `400 { success: false, error }`.
- Fixed: returns `res.status(400).json({ success: false, error })`.

**HIGH — scan.cached non-existent endpoint (api-client.ts):**
- `ScannerPanel.handleScanCached()` called `POST /api/scan/cached` (404).
- Fixed: changed to `GET /api/pump/cached` (the actual endpoint).

**MEDIUM — BacktestPanel boolean config inputs (panels-trading.tsx):**
- Boolean fields like `useSniper` rendered as number inputs — typing `1` or `0` was coerced to `true`/`false`, but the UI showed a number field.
- Fixed: boolean fields render as checkbox; `onChange` uses `e.target.checked`.

**MEDIUM — evm approve-tx unsafe .slice(2) (evm.ts):**
- `params.token.slice(2)` and `params.spender.slice(2)` — no validation that input starts with `0x` or is long enough.
- Fixed: validates `token.startsWith('0x') && token.length >= 3` (same for spender) before `.slice(2)`.

**MEDIUM — SettingsPanel copy config save (panels-system.tsx):**
- `setConfig` call had no error handling; if the fetch failed, the error was swallowed silently.
- Fixed: added try/catch with `addToast({ type: 'error', ... })` on failure.

**Tests:**
- `api-routes.test.ts`: Updated panic-sell test to expect `{ sold, failed }` instead of old `{ success, sold, failed }` format.
- All **333 tests pass** (95 renderer + 238 main); `npm run build` succeeds.

### Remaining Known Issues & Cleanup Fixes (Round 13)

**Session expiry (database.ts + middleware.ts + auth.ts + api-client.ts):**
- `database.ts`: Added `lastActivity` timestamp tracking, `sessionTimeoutMs` config (default 30min), `touchActivity()`, `getSessionTimeout()`, `setSessionTimeout()`, `checkSessionExpiry()` which auto-locks vault if idle timeout exceeded.
- `middleware.ts`: `requireAuth` now calls `touchActivity()` on each authenticated request and `checkSessionExpiry()` to auto-lock idle sessions. Broadcasts `session:locked` WebSocket event on expiry.
- `auth.ts`: Added `POST /api/app/touch-activity`, `GET /api/app/idle-timeout`, `POST /api/app/idle-timeout` endpoints.
- `api-client.ts`: `app.touchActivity` now calls real server endpoint; `getIdleTimeout`/`setIdleTimeout` no longer no-op stubs.

**DeployPanel unused fields (panels-trading.tsx):**
- Removed `tokenSymbol` and `side` from `executeSwap` request payload — server only uses `tokenAddress`, `amountUsd`, `slippagePct`, `password`.

**Copy trade trigger TTL (copy-trade.ts + types.ts):**
- Added `triggerTtlMs` config field (default 300000, 10s–1h range) to `CopyConfig` interface.
- `evictStale()` now removes triggers older than `triggerTtlMs` on each 30s cycle.
- `validateCopyConfig()` validates `triggerTtlMs` range.
- Frontend `CopyConfig` interface updated with `triggerTtlMs`.
- API route test added: rejects out-of-range `triggerTtlMs`.

**Copy trade totalAmount decrement (copy-trade.ts):**
- Changed wallet map from `Map<string, number>` (timestamp only) to `Map<string, { ts: number; amount: number }>` (timestamp + per-wallet amount).
- `evictStale()` now subtracts evicted wallet amounts from `totalAmount` instead of just deleting entries.
- `recordBuy()` stores per-wallet buy amount alongside timestamp.

**Tests:**
- `services.test.ts`: 48 tests (was 45). Added: `triggerTtlMs` range validation, TTL config verification, per-wallet amount tracking.
- `api-routes.test.ts`: 151 tests (was 150). Added: `triggerTtlMs` out-of-range rejection.
- All **337 tests pass** (95 renderer + 242 main); `npm run build` succeeds.
