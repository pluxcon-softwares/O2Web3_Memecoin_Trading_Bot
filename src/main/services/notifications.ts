export interface NotificationConfig {
  discordWebhook?: string;
  telegramBotToken?: string;
  telegramChatId?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
  smtpFrom?: string;
  smtpTo?: string;
  enabled: boolean;
}

export async function sendDiscord(webhookUrl: string, title: string, body: string): Promise<boolean> {
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        embeds: [{
          title,
          description: body,
          color: 0x00ff88,
          timestamp: new Date().toISOString(),
        }],
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendTelegram(botToken: string, chatId: string, title: string, body: string): Promise<boolean> {
  try {
    const text = `*${title}*\n${body}`;
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'Markdown' }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendSmtpEmail(host: string, port: number, user: string, pass: string, from: string, to: string, subject: string, body: string): Promise<boolean> {
  try {
    const res = await fetch(`https://api.sendgrid.com/v3/mail/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: to }] }],
        from: { email: from },
        subject,
        content: [{ type: 'text/plain', value: body }],
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendNotification(cfg: NotificationConfig, title: string, body: string): Promise<{ discord: boolean; telegram: boolean; email: boolean }> {
  let discord = false;
  let telegram = false;
  let email = false;

  if (cfg.discordWebhook) {
    discord = await sendDiscord(cfg.discordWebhook, title, body);
  }
  if (cfg.telegramBotToken && cfg.telegramChatId) {
    telegram = await sendTelegram(cfg.telegramBotToken, cfg.telegramChatId, title, body);
  }
  if (cfg.smtpHost && cfg.smtpUser && cfg.smtpPass && cfg.smtpFrom && cfg.smtpTo) {
    email = await sendSmtpEmail(cfg.smtpHost, cfg.smtpPort || 587, cfg.smtpUser, cfg.smtpPass, cfg.smtpFrom, cfg.smtpTo, title, body);
  }

  return { discord, telegram, email };
}
