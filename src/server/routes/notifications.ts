import { Router, Request, Response } from 'express';
import { configGet, configSet, getNotificationHistory } from '../../main/database';
import { sendNotification } from '../../main/services/notifications';
import { NOTIFICATIONS_KEY, assertUrl, sendError } from './middleware';

function maskUrl(url: string): string {
  if (!url || typeof url !== 'string') return '';
  try {
    const u = new URL(url);
    const host = u.hostname;
    return `${u.protocol}//***@${host}`;
  } catch {
    return '***';
  }
}

function maskToken(token: string): string {
  if (!token || typeof token !== 'string') return '';
  if (token.length <= 8) return '***';
  return token.slice(0, 4) + '***' + token.slice(-4);
}

function maskNotificationConfig(cfg: Record<string, unknown>): Record<string, unknown> {
  return {
    enabled: cfg.enabled,
    discordWebhook: cfg.discordWebhook ? maskUrl(cfg.discordWebhook as string) : '',
    telegramBotToken: cfg.telegramBotToken ? maskToken(cfg.telegramBotToken as string) : '',
    telegramChatId: cfg.telegramChatId || '',
  };
}

function maskAlertConfigs(configs: unknown[]): unknown[] {
  return configs.map((item) => {
    const cfg = item as Record<string, unknown>;
    return {
      ...cfg,
      webhookUrl: cfg.webhookUrl ? maskUrl(cfg.webhookUrl as string) : '',
      smtpPass: cfg.smtpPass ? '***' : '',
    };
  });
}

export function registerNotificationRoutes(app: Router) {
  // ── notification ────────────────────────────────
  app.post('/api/notification/send', async (req: Request, res: Response) => {
    try {
      const { title, body } = req.body;
      const raw = configGet(NOTIFICATIONS_KEY);
      if (!raw) { res.status(400).json({ success: false, error: 'No notification config' }); return; }
      const cfg = JSON.parse(raw);
      if (!cfg.enabled) { res.status(400).json({ success: false, error: 'Notifications disabled in config' }); return; }
      const result = await sendNotification({
        discordWebhook: cfg.discordWebhook,
        telegramBotToken: cfg.telegramBotToken,
        telegramChatId: cfg.telegramChatId,
        enabled: cfg.enabled,
      }, title, body);
      res.json({ success: result.discord || result.telegram, ...result });
    } catch (err: unknown) {
      sendError(res, 500, 'Failed to send notification', { error: err, context: 'POST /api/notification/send' });
    }
  });

  app.post('/api/notification/config', (req: Request, res: Response) => {
    try {
      const body = req.body;
      if (body.discordWebhook && !assertUrl(body.discordWebhook)) {
        res.status(400).json({ success: false, error: 'Invalid discord webhook URL' }); return;
      }
      if (body.telegramBotToken && (typeof body.telegramBotToken !== 'string' || body.telegramBotToken.length < 10)) {
        res.status(400).json({ success: false, error: 'Invalid telegram bot token' }); return;
      }
      configSet(NOTIFICATIONS_KEY, JSON.stringify(body));
      res.json({ success: true });
    } catch { res.status(500).json({ success: false }); }
  });

  app.get('/api/notification/config', (_req: Request, res: Response) => {
    try {
      const raw = configGet(NOTIFICATIONS_KEY);
      if (raw) { res.json(maskNotificationConfig(JSON.parse(raw))); return; }
      res.json({ enabled: false });
    } catch { res.status(500).json({ enabled: false }); }
  });

  app.get('/api/notification/history', (_req: Request, res: Response) => {
    try { res.json(getNotificationHistory()); } catch { res.status(500).json([]); }
  });

  // ── alerts ──────────────────────────────────────
  app.get('/api/alerts/configs', (_req: Request, res: Response) => {
    try {
      const raw = configGet('alert_configs');
      if (raw) { res.json(maskAlertConfigs(JSON.parse(raw))); return; }
      res.json([
        { channel: 'discord', enabled: false, webhookUrl: '', notifyOn: ['buy', 'sell', 'tp', 'sl', 'panic'] },
        { channel: 'telegram', enabled: false, webhookUrl: '', notifyOn: ['buy', 'sell', 'tp', 'sl', 'panic'] },
        { channel: 'email', enabled: false, webhookUrl: '', smtpHost: '', smtpPort: 587, smtpUser: '', smtpPass: '', emailTo: '', notifyOn: ['buy', 'sell', 'tp', 'sl', 'panic'] },
      ]);
    } catch { res.status(500).json([]); }
  });

  app.post('/api/alerts/configs', (req: Request, res: Response) => {
    try {
      const configs = Array.isArray(req.body) ? req.body : [req.body];
      for (const cfg of configs) {
        if (cfg.channel && !['discord', 'telegram', 'email'].includes(cfg.channel)) {
          res.status(400).json({ success: false, error: `Invalid channel: ${cfg.channel}` }); return;
        }
        if (cfg.webhookUrl && !assertUrl(cfg.webhookUrl)) {
          res.status(400).json({ success: false, error: 'Invalid webhook URL' }); return;
        }
      }
      configSet('alert_configs', JSON.stringify(req.body));
      res.json({ success: true });
    } catch { res.status(500).json({ success: false }); }
  });

  app.post('/api/alerts/test', async (req: Request, res: Response) => {
    try {
      const raw = configGet(NOTIFICATIONS_KEY);
      if (!raw) { res.status(400).json({ success: false }); return; }
      const cfg = JSON.parse(raw);
      const result = await sendNotification({
        discordWebhook: cfg.discordWebhook,
        telegramBotToken: cfg.telegramBotToken,
        telegramChatId: cfg.telegramChatId,
        enabled: true,
      }, 'O2Web3 Alert Test', 'This is a test notification from O2Web3 Trading Bot.');
      res.json({ success: result.discord || result.telegram });
    } catch (err: unknown) {
      res.status(500).json({ success: false, error: (err instanceof Error ? err.message : String(err)) || 'Notification test failed' });
    }
  });
}
