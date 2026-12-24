/** Known DEX / settlement contracts → display name (lowercase address keys). */

const ETHEREUM: Record<string, string> = {
  // CoW Protocol
  '0x9008d19f58aabd9ed0d60971565aa8510560ab41': 'CoWSwap',
  '0x23da9ade38e4477b316703c701186b586765c3b1': 'CoWSwap',
  // Uniswap
  '0x7a250d5630b4cf539739df2c5dacb4c659f2488d': 'Uniswap V2',
  '0xe592427a0aece92de3edee1f18e0157c05861564': 'Uniswap V3',
  '0x68b3465833fb72a70ecdf485e0e4c7bd8665fc45': 'Uniswap',
  '0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad': 'Uniswap',
  '0x66a9893cc07d91d95644aedd05d03f95e1dba8af': 'Uniswap',
  // 1inch
  '0x1111111254eeb25477b68fb85ed929f73a960582': '1inch',
  '0x111111125421ca6dc452d289314280a0f8842a65': '1inch',
  '0x1111111254fb6c44bac0bed2854e76f90643097d': '1inch',
  // 0x / Matcha
  '0xdef1c0ded9bec7f1a1670819833240f027b25eff': '0x',
  // Paraswap
  '0xdef171fe48cf0115b1d675349878266c75dfe59e': 'ParaSwap',
  // Curve
  '0x99a58482bd75cbab83b27ec03ca68ed503f98bda': 'Curve',
  // Kyber
  '0x6131b5fae19ea4f9d964eac0408e4408b66337b5': 'KyberSwap',
};

const BASE: Record<string, string> = {
  '0x2626664c2603336e57b271c5c0b26f421741e481': 'Uniswap',
  '0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad': 'Uniswap',
  '0x1111111254eeb25477b68fb85ed929f73a960582': '1inch',
  '0xdef1c0ded9bec7f1a1670819833240f027b25eff': '0x',
};

const ARBITRUM: Record<string, string> = {
  '0xe592427a0aece92de3edee1f18e0157c05861564': 'Uniswap V3',
  '0x68b3465833fb72a70ecdf485e0e4c7bd8665fc45': 'Uniswap',
  '0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad': 'Uniswap',
  '0x1111111254eeb25477b68fb85ed929f73a960582': '1inch',
  '0xdef1c0ded9bec7f1a1670819833240f027b25eff': '0x',
};

const OPTIMISM: Record<string, string> = {
  '0xe592427a0aece92de3edee1f18e0157c05861564': 'Uniswap V3',
  '0x68b3465833fb72a70ecdf485e0e4c7bd8665fc45': 'Uniswap',
  '0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad': 'Uniswap',
  '0x1111111254eeb25477b68fb85ed929f73a960582': '1inch',
};

const POLYGON: Record<string, string> = {
  '0xe592427a0aece92de3edee1f18e0157c05861564': 'Uniswap V3',
  '0x68b3465833fb72a70ecdf485e0e4c7bd8665fc45': 'Uniswap',
  '0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad': 'Uniswap',
  '0x1111111254eeb25477b68fb85ed929f73a960582': '1inch',
};

const BY_CHAIN: Record<string, Record<string, string>> = {
  ethereum: ETHEREUM,
  base: BASE,
  arbitrum: ARBITRUM,
  optimism: OPTIMISM,
  polygon: POLYGON,
  unichain: {
    '0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad': 'Uniswap',
  },
};

export function resolveDexProtocol(
  chainId: string,
  addresses: Array<string | null | undefined>,
): string | null {
  const map = BY_CHAIN[chainId] ?? ETHEREUM;
  for (const raw of addresses) {
    if (!raw) continue;
    const key = raw.trim().toLowerCase();
    const hit = map[key] ?? ETHEREUM[key];
    if (hit) return hit;
  }
  return null;
}
