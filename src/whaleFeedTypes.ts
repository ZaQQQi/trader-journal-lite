export type WhaleFeedEvent = {
  address: string;
  coin: string;
  side: 'long' | 'short';
  size: number;
  sizeDelta: number;
  notionalUsd: number;
  kind: 'open' | 'close' | 'increase' | 'decrease';
  at: string;
  /** Первый снимок кошелька (после рестарта / новый адрес) — не слать в Telegram как «открытие». */
  bootstrap?: boolean;
};

export type WhaleFeedSnapshot = {
  events: WhaleFeedEvent[];
  addresses: string[];
  minUsd: number;
  fetchedAt: string;
  errors: Record<string, string>;
};
