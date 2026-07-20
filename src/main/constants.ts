// Shared constants — single source of truth for duplicated values across the codebase

// ── Token Mints ───────────────────────────────────
export const WSOL_MINT = 'So11111111111111111111111111111111111111112';
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const LAMPORTS_PER_SOL = 1e9;

// ── API Base URLs ─────────────────────────────────
export const DEXSCREENER_API = 'https://api.dexscreener.com';
export const DEXSCREENER_BASE_URL = 'https://dexscreener.com';
export const JUPITER_PRICE_API = 'https://price.jup.ag/v6';
export const FLASHBOTS_SOLANA_RPC = 'https://solana-relay.flashbots.net';

// ── Trading Defaults ──────────────────────────────
export const DEFAULT_SWAP_AMOUNT = 1_000_000; // 1 SOL in lamports
export const SOL_USD_ESTIMATE = 140; // fallback — dynamic price preferred
