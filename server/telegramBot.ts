const TELEGRAM_API = 'https://api.telegram.org';

export type TelegramSendResult =
  | { ok: true }
  | { ok: false; error: string };

export async function sendTelegramMessage(
  botToken: string,
  chatId: string,
  text: string,
): Promise<TelegramSendResult> {
  const token = botToken.trim();
  const chat = chatId.trim();
  if (!token || !chat) return { ok: false, error: 'Missing token or chat id' };
  if (text.length > 4096) {
    return { ok: false, error: 'Message too long' };
  }

  try {
    const res = await fetch(`${TELEGRAM_API}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chat,
        text,
        disable_web_page_preview: true,
      }),
    });
    const data = (await res.json()) as { ok?: boolean; description?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.description ?? `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Telegram request failed';
    return { ok: false, error: msg };
  }
}

/** Upload a small text/JSON document via Telegram Bot API sendDocument. */
export async function sendTelegramDocument(
  botToken: string,
  chatId: string,
  filename: string,
  content: string | Uint8Array,
  caption?: string,
): Promise<TelegramSendResult> {
  const token = botToken.trim();
  const chat = chatId.trim();
  const name = filename.trim() || 'file.json';
  if (!token || !chat) return { ok: false, error: 'Missing token or chat id' };

  try {
    const bytes =
      typeof content === 'string'
        ? Buffer.from(content, 'utf8')
        : Buffer.from(content);
    const form = new FormData();
    form.append('chat_id', chat);
    form.append(
      'document',
      new Blob([bytes], { type: 'application/json' }),
      name,
    );
    if (caption?.trim()) {
      form.append('caption', caption.trim().slice(0, 1024));
    }
    const res = await fetch(`${TELEGRAM_API}/bot${token}/sendDocument`, {
      method: 'POST',
      body: form,
    });
    const data = (await res.json()) as { ok?: boolean; description?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.description ?? `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Telegram document failed';
    return { ok: false, error: msg };
  }
}

export function formatPriceAlertTelegramMessage(input: {
  displaySymbol: string;
  condition: 'above' | 'below' | 'reach';
  targetPrice: number;
  priceUsd: number;
  botName?: string;
}): string {
  const dir =
    input.condition === 'above' ? '≥' : input.condition === 'below' ? '≤' : '→';
  const condLine =
    input.condition === 'reach'
      ? `Достигнута цена: $${formatUsd(input.targetPrice)}`
      : `Условие: ${dir} $${formatUsd(input.targetPrice)}`;
  const lines = [
    `🔔 ${input.displaySymbol}`,
    condLine,
    `Сейчас: $${formatUsd(input.priceUsd)}`,
    'Trader Journal',
  ];
  if (input.botName?.trim()) {
    lines.splice(3, 0, `Бот: ${input.botName.trim()}`);
  }
  return lines.join('\n');
}

function formatUsd(n: number): string {
  return n.toLocaleString('en-US', {
    minimumFractionDigits: n >= 1 ? 2 : 4,
    maximumFractionDigits: n >= 1 ? 2 : 6,
  });
}
