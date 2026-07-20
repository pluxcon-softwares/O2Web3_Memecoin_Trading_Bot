export class PaperTradeEngine {
  private _balance = 10000;
  private _mode = 'paper';
  private _slippagePct = 3;
  private _tradeDelayMs = 0;
  private _positions: any[] = [];

  getState() {
    return {
      mode: this._mode,
      balance: this._balance,
      slippagePct: this._slippagePct,
      tradeDelayMs: this._tradeDelayMs,
      openPositions: this._positions.length,
      pnl: 0,
      pnlPercent: 0,
      closedTrades: 0,
      openTrades: this._positions.length,
    };
  }

  setMode(mode: string) { this._mode = mode; }
  reset(balance?: number) { this._balance = balance ?? 10000; this._positions = []; }
  deposit(amount: number) { this._balance += amount; }
  withdraw(amount: number) {
    if (amount > this._balance) return { success: false, error: 'Insufficient balance' };
    this._balance -= amount;
    return { success: true };
  }
  setSlippage(pct: number) { this._slippagePct = pct; }
  setDelay(ms: number) { this._tradeDelayMs = ms; }
  setBalance(balance: number) { this._balance = balance; }
}
