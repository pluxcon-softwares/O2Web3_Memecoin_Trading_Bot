# O2Web3 Trading Bot — Development Plan

## Current State (as of July 2026)
- 333 tests pass (95 renderer + 238 main), `npm run build` succeeds
- 11 route modules + thin orchestrator (`api.ts` ~160 lines)
- 0 explicit `any` in route modules (7 in `database.ts` sql.js layer — inherent)
- Copy trade: full aggregation engine, auto-execute, WS trigger broadcasts, periodic eviction, retry on failure, positionSizeUsd/scanBeforeBuy wired
- Sniper bot: all critical/high bugs fixed (buy lock, amount calc, signed fallback tx, WS TP/SL, op queue, partial sell, Jito signature, trade history amounts, wallet_id persistence, buy/sell confirmation, validateSniperConfig)

## Completed — All Prior Rounds
See `AGENTS.md` for full history (Rounds 1–9, production hardening, P0–P3 fixes, C1–C3, copy trade wiring, take rate, sniper fixes).

---

## Copy Trade — Remaining Issues (Medium/Low)

### MEDIUM

| # | Issue | Location | Fix | Status |
|---|-------|----------|-----|--------|
| M1 | `evictStale` runs O(n) on every `recordBuy` | `copy-trade.ts` | Periodic 30s interval | **FIXED (R11)** |
| M2 | Triggers never cleaned up by age | `copy-trade.ts` | Add TTL (e.g., 5 min) | Open |
| M3 | `totalAmount` never decremented for expired wallets | `copy-trade.ts` | Per-wallet amount tracking | Open (low priority — per-trigger `totalBuyAmount` covers display) |
| M4 | `fireTrigger` snapshot frozen at trigger time | `copy-trade.ts` | Update on subsequent buys for failed triggers | **FIXED (R11)** |
| M5 | Dedup window dead code for wallet re-counting | `copy-trade.ts` | Evict empty entries after window | **FIXED (R11)** |
| M6 | Callback failure not surfaced in trigger data | `copy-trade.ts` | `trigger.executed = !!sig` | **FIXED (R11)** |

### LOW

| # | Issue | Location | Fix |
|---|-------|----------|-----|
| L1 | `setConfig` no validation (now fixed for route/DB path, but programmatic callers bypass) | `copy-trade.ts` | Acceptable — internal use only |
| L2 | `getTriggers()` returns shallow copies of shared objects | `copy-trade.ts` | Deep clone if needed; HTTP serialization is safe |
| L3 | `mempool.stop()` clears callbacks; re-registration lost | `mempool.ts` | Only affects edge case (no current route triggers `stop()` outside shutdown) |

### TEST GAPS

| Test | Priority | Status |
|------|----------|--------|
| `evictStale` removes entry after 2× windowMs | Medium | Partial — empty entries cleaned |
| Same wallet re-counted after windowMs expiry (M5) | Medium | **FIXED (R11)** |
| Trigger cap: 51st trigger replaces oldest | Low | Covered |
| `totalAmount` correctness with multiple wallets | Low | Open (low priority) |
| `getConfig` returns independent copy | Low | Covered |
| Activity with empty `tokenTransfers` array vs missing field | Low | Covered |
| `setConfig` partial/empty object edge cases | Low | **FIXED (R11)** |

---

## Remaining Production Gaps

### HIGH

| # | Issue | Location | Fix | Status |
|---|-------|----------|-----|--------|
| H1 | No session expiry — stays unlocked until explicit lock/restart | `database.ts` | Add session TTL (e.g., 30 min idle) | Open |
| H2 | `POST /api/deploy/swap` requires password every time | `trading.ts` | Consider session-based auth for repeated swaps | Open |
| H3 | No rate limiting on `/api/deploy/swap` | `trading.ts` | Add per-IP rate limit (e.g., 5/min) | Open |
| H4 | `updatePositions` PnL division by zero when `entryPrice = 0` | `sniper.ts` | Guard: if `entryPrice === 0`, skip PnL calc | **FIXED (R10)** |
| H5 | Mempool `tokenTransfers` includes all balance changes (not just traded token) | `mempool.ts` | Filter to only include tokens with balance changes matching a buy/sell pattern | Open |

### MEDIUM

| # | Issue | Location | Fix |
|---|-------|----------|-----|
| M7 | No graceful handling of corrupted position data in DB | `sniper.ts` | Wrap position deserialization; skip corrupt entries |
| M8 | `sniper.start()` calls `configSet` (DB write) on every start | `sniper.ts` | Only persist if config actually changed |
| M9 | No max retry limit on Jupiter quote backoff | `solana.ts` | Already capped at 3 — acceptable |
| M10 | `WalletMonitor` doesn't persist watch list across restarts | `mempool.ts` | Reload from DB on start (already done in `api.ts:108-116`) |

### LOW

| # | Issue | Location | Fix |
|---|-------|----------|-----|
| L4 | `index.ts` TLS cert/key read is sync | `index.ts` | Acceptable — runs once at startup |
| L5 | `requestLogger` doesn't log request body | `index.ts` | Only in debug mode to avoid logging secrets |
| L6 | No OpenAPI/Swagger spec | `api.ts` | Nice-to-have for frontend generation |
| L7 | No health check for WebSocket server | `ws.ts` | Add `/api/ws/health` endpoint |

---

## Recommended Next Steps (Priority Order)

### Phase 1 — Immediate (1–2 days)
1. ~~**H4 — PnL division by zero guard**~~ **DONE (R10)**
2. ~~**M5 — Fix dead dedup window**~~ **DONE (R11)**
3. ~~**M1 — Optimize evictStale**~~ **DONE (R11)**
4. ~~**M4 — Live trigger updates**~~ **DONE (R11)**
5. ~~**M6 — CopyTrigger.failed field**~~ **DONE (R11)**
6. ~~**Add missing copy trade tests**~~ **DONE (R11)**

### Phase 2 — Short-term (3–5 days)
7. **M2 — Trigger TTL** (copy-trade.ts) — add `createdAt`, filter stale triggers
8. **H1 — Session expiry** (database.ts + middleware.ts) — add `lastActivity` timestamp, auto-lock after TTL
9. **H3 — Deploy swap rate limiting** (trading.ts) — add per-IP rate limit
10. **H5 — Mempool token filter** (mempool.ts) — filter `tokenTransfers` to only relevant tokens
11. **M8 — Prevent redundant config persistence** (sniper.ts)

### Phase 3 — Medium-term (1–2 weeks)
12. **M7 — Corrupt position handling** (sniper.ts) — wrap deserialization, skip corrupt entries
13. **L6 — OpenAPI spec** (api.ts) — nice-to-have for frontend generation
14. **L7 — WebSocket health check** (ws.ts) — add `/api/ws/health` endpoint
15. **Performance profiling** — identify bottlenecks in high-frequency paths

### Phase 4 — Nice-to-have
16. **L5 — Debug request body logging** (index.ts)

---

## Architecture Notes

### Copy Trade Flow
```
Mempool activity → api.ts wiring → copyEngine.recordBuy(activity)
  ↓ (filters: only buys, non-WSOL token, not disabled)
  ↓ (dedup: skip same wallet within windowMs)
  ↓ (evict stale entries via periodic interval)
  ↓ (threshold: wallets.size >= minWallets)
  ↓ (fire: create CopyTrigger, dispatch callback if autoExecute)
  ↓
sniper.executeCopyBuy(tokenAddress, { positionSizeUsd, scanBeforeBuy })
  ↓ (optional: scanner.scan() for honeypot check)
  ↓ (fetch token info from DexScreener via rate limiter)
  ↓ (reject price=0 zombie positions)
  ↓ (build DetectedToken, call executeBuy with TAKE_RATE)
  ↓ (Jupiter quote + sign + send + confirm)
  ↓
broadcast('copy:trigger', trigger) → WebSocket → frontend
trigger.executed = true (on success) / false (on failure)
```

### Take Rate Flow
```
All Jupiter calls → platformFeeBps=30 (0.30%), feeAccount=TAKE_RATE_FEE_WALLET
Applied to: sniper buy/sell, manual swap, sidecar, copy trade
Paper trade: simulated (no fee deducted)
```

### Auth Flow
```
POST /api/db/init → setup password → AES-256-GCM master key
POST /api/db/auth → verify password → unlock vault
GET/POST/* routes → requireAuth middleware → check isPasswordSet + vault unlocked
Session: no expiry (Phase 2 will add TTL — see H1)
```

---

## Test Counts
- Renderer: 95 tests (7 files)
- Main: 238 tests (3 files)
- Total: 333 tests
- Build: `npm run build` succeeds zero errors
