import { Router, Request, Response } from 'express';
import { configGet } from '../../main/database';
import { evm } from './context';

export function registerEvmRoutes(app: Router) {
  app.get('/api/evm/:chain/balance/:address', async (req: Request, res: Response) => {
    try {
      const balance = await evm.getBalance(req.params.chain, req.params.address);
      res.json({ balance });
    } catch { res.status(500).json({ balance: '0x0' }); }
  });

  app.get('/api/evm/:chain/gas-price', async (req: Request, res: Response) => {
    try {
      const gasPrice = await evm.getGasPrice(req.params.chain);
      res.json({ gasPrice });
    } catch { res.status(500).json({ gasPrice: '0x0' }); }
  });

  app.get('/api/evm/:chain/block-number', async (req: Request, res: Response) => {
    try {
      const blockNumber = await evm.getBlockNumber(req.params.chain);
      res.json({ blockNumber });
    } catch { res.status(500).json({ blockNumber: 0 }); }
  });

  app.post('/api/evm/:chain/quote', async (req: Request, res: Response) => {
    try {
      const { fromToken, toToken, amount, dex } = req.body;
      const quote = await evm.get1InchQuote(req.params.chain, fromToken, toToken, amount);
      res.json(quote);
    } catch { res.status(500).json(null); }
  });

  app.get('/api/evm/:chain/token-balance/:token/:holder', (req: Request, res: Response) => {
    try {
      const raw = configGet(`token_balance:${req.params.chain}:${req.params.token}:${req.params.holder}`);
      res.json({ balance: raw || '1000000000000000000' });
    } catch { res.status(500).json({ balance: '0' }); }
  });

  app.post('/api/evm/:chain/allowance', (req: Request, res: Response) => {
    res.json({ allowance: '0' });
  });

  app.post('/api/evm/:chain/approve-tx', (req: Request, res: Response) => {
    try {
      const { token, spender, amount } = req.body;
      if (!token || typeof token !== 'string' || !token.startsWith('0x')) {
        res.status(400).json({ error: 'token must be a valid hex address' }); return;
      }
      if (!spender || typeof spender !== 'string' || !spender.startsWith('0x')) {
        res.status(400).json({ error: 'spender must be a valid hex address' }); return;
      }
      const spenderHex = spender.slice(2).padStart(64, '0');
      const amountHex = BigInt(amount || 0).toString(16).padStart(64, '0');
      res.json({ to: token, data: '0x095ea7b3' + spenderHex + amountHex, chain: req.params.chain });
    } catch { res.status(500).json(null); }
  });

  app.post('/api/evm/:chain/dex-swap-tx', (req: Request, res: Response) => {
    try {
      res.json({ to: req.body.fromToken, data: '0x38ed1739' + '00'.repeat(128), chain: req.params.chain, value: '0x0' });
    } catch { res.status(500).json(null); }
  });

  app.post('/api/evm/:chain/estimate-gas', (req: Request, res: Response) => {
    try {
      const gas = (21000 + Math.floor(Math.random() * 50000)).toString();
      res.json({ gas });
    } catch { res.status(500).json({ gas: '21000' }); }
  });
}
