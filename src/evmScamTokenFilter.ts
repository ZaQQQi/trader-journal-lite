export type ScamTokenProbe = {
  symbol: string;
  name: string;
  usdValue: number | null;
  contractAddress: string | null;
};

const URL_RE = /(?:https?:\/\/|www\.|t\.me\/|t\.ly\/|bit\.ly\/)/i;
const SUSPICIOUS_TLD_RE =
  /\.(?:top|cfd|xyz|lol|site|click|bond|icu|buzz|sbs|cam|shop|monster|quest|homes|gq|tk|ml|ga|cf|pw)\b/i;

const SCAM_PHRASE_RE = [
  /visit to claim/i,
  /claim within/i,
  /claim your/i,
  /claim\s+\$/i,
  /\*\s*visit/i,
  /voucher at/i,
  /airdrop/i,
  /free claim/i,
  /round\s*1/i,
  /claim at/i,
  /claim now/i,
  /reward/i,
  /bonus\.com/i,
  /eth-bonus/i,
  /me-qr\.com/i,
  /opchain\.lol/i,
  /kuroro\.gg/i,
  /tablehockey\.xyz/i,
  /fyde\.cc/i,
];

const PIPE_PROMO_RE = /\|\s*[*[]|\|\s*t\.(?:me|ly)\//i;

/**
 * Эвристика для dust/airdrop-спама в ERC-20 (URLs, «claim», фейковые airdrop).
 * Native coin (ETH/BNB) не фильтруется.
 */
export function isLikelyScamToken(token: ScamTokenProbe): boolean {
  if (token.contractAddress == null) return false;

  const symbol = token.symbol.trim();
  const name = token.name.trim();
  const text = `${symbol} ${name}`;

  if (!symbol && !name) return true;

  if (URL_RE.test(text)) return true;
  if (SUSPICIOUS_TLD_RE.test(text)) return true;
  if (SCAM_PHRASE_RE.some((re) => re.test(text))) return true;
  if (PIPE_PROMO_RE.test(text)) return true;

  if (/^www\./i.test(symbol)) return true;
  if (/\.(top|cfd|xyz|lol|site|click|bond|icu)\b/i.test(symbol)) return true;
  if (/\(\s*[^)]+\.(top|cfd|xyz|lol|site|fi)\s*\)/i.test(text)) return true;

  if (/✅|🎁|💰|🚀/.test(text)) return true;

  if (symbol.length > 28 && /claim|airdrop|visit|reward|voucher/i.test(text)) return true;

  if (
    token.usdValue == null &&
    /claim|airdrop|visit|www\.|t\.me|t\.ly|\.top|\.cfd|\.xyz|\.lol/i.test(text)
  ) {
    return true;
  }

  return false;
}

export function filterScamTokens<T extends ScamTokenProbe>(tokens: T[]): {
  visible: T[];
  hiddenCount: number;
} {
  const visible: T[] = [];
  let hiddenCount = 0;
  for (const token of tokens) {
    if (isLikelyScamToken(token)) {
      hiddenCount += 1;
    } else {
      visible.push(token);
    }
  }
  return { visible, hiddenCount };
}
