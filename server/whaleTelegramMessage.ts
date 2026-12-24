import type { WhaleFeedEvent } from '../src/whaleFeedTypes.ts';
import type { WhaleTelegramConfig, WhaleTelegramInstantKinds } from '../src/whaleTelegramTypes.ts';

const KIND_RU: Record<WhaleFeedEvent['kind'], string> = {
  open: 'Открытие',
  close: 'Закрытие',
  increase: 'Увеличение',
  decrease: 'Уменьшение',
};

function shortAddr(address: string): string {
  const a = address.toLowerCase();
  if (a.length < 12) return a;
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

function formatUsd(n: number): string {
  return (
    '$' +
    Math.abs(n).toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })
  );
}

function walletLabel(config: WhaleTelegramConfig, address: string): string {
  const name = config.walletNames[address.toLowerCase()];
  return name?.trim() ? name.trim() : shortAddr(address);
}

export function formatWhaleInstantTelegramMessage(
  config: WhaleTelegramConfig,
  event: WhaleFeedEvent,
): string {
  const side = event.side === 'short' ? 'Short' : 'Long';
  const kind = KIND_RU[event.kind];
  const lines = [
    '🐋 Whale Monitor',
    `${walletLabel(config, event.address)} · ${event.coin}`,
    `${kind} ${side}`,
    `Δ ${event.sizeDelta >= 0 ? '+' : ''}${event.sizeDelta.toLocaleString('en-US', { maximumFractionDigits: 6 })} · ${formatUsd(event.notionalUsd)}`,
    `Позиция: ${event.size.toLocaleString('en-US', { maximumFractionDigits: 6 })}`,
    shortAddr(event.address),
    'Trader Journal',
  ];
  return lines.join('\n');
}

export function formatWhaleDailySummaryTelegramMessage(
  config: WhaleTelegramConfig,
  events: WhaleFeedEvent[],
  periodLabel: string,
): string {
  const filtered = events
    .filter((e) => e.notionalUsd >= config.summaryMinNotionalUsd)
    .sort((a, b) => b.notionalUsd - a.notionalUsd);

  const lines = ['🐋 Whale Monitor — сводка', periodLabel, `Событий: ${filtered.length}`, ''];

  if (filtered.length === 0) {
    lines.push('За период нет движений выше порога.');
  } else {
    const max = 25;
    for (const e of filtered.slice(0, max)) {
      const kind = KIND_RU[e.kind];
      const side = e.side === 'short' ? 'S' : 'L';
      lines.push(
        `• ${walletLabel(config, e.address)} ${e.coin} ${kind} ${side} ${formatUsd(e.notionalUsd)}`,
      );
    }
    if (filtered.length > max) {
      lines.push(`… ещё ${filtered.length - max}`);
    }
  }

  lines.push('', 'Trader Journal');
  return lines.join('\n').trim();
}

export function formatWhaleTelegramTestMessage(): string {
  return '🐋 Trader Journal — тест Whale Telegram. Оповещения по кошелькам работают.';
}

export function eventPassesInstantKinds(
  kind: WhaleFeedEvent['kind'],
  kinds: WhaleTelegramInstantKinds,
): boolean {
  return kinds[kind] === true;
}
