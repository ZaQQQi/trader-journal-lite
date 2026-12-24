import {
  createPublicClient,
  fallback,
  formatUnits,
  getAddress,
  http,
  isAddress,
  type Address,
  type PublicClient,
} from 'viem';
import { AAVE_MARKETS, type AaveMarketId } from '@/aaveMarkets';

const BASE_CURRENCY_DECIMALS = 8;
const HF_INFINITE = 115792089237316195423570985008687907853269984665640564039457584007913129639935n;
const SECONDS_PER_YEAR = 31_536_000n;
const RAY = 10n ** 27n;

export type AaveDepositRow = {
  asset: Address;
  symbol: string;
  amount: number;
  amountUsd: number;
  sharePct: number;
  apyPct: number | null;
  isCollateral: boolean;
  liquidationThresholdPct: number;
  currentPrice: number | null;
  liquidationPrice: number | null;
  /** На сколько % может упасть цена до ликвидации (при неизменных остальных активах). */
  dropToLiquidationPct: number | null;
};

export type AaveBorrowRow = {
  asset: Address;
  symbol: string;
  amount: number;
  amountUsd: number;
  sharePct: number;
  apyPct: number | null;
  /** Основной залог (крупнейший по USD). */
  collateralSymbol: string | null;
  /** Все активы в залоге. */
  collateralSymbols: string[];
  /** Цена основного залога, при которой HF ≈ 1 (остальные без изменений). */
  collateralLiquidationPrice: number | null;
  dropToLiquidationPct: number | null;
};

export type AaveAccountSummary = {
  totalCollateralUsd: number;
  totalDebtUsd: number;
  availableBorrowUsd: number;
  ltvPct: number;
  liquidationThresholdPct: number;
  healthFactor: number | null;
};

export type AaveWalletSnapshot = {
  marketId: AaveMarketId;
  wallet: Address;
  summary: AaveAccountSummary;
  deposits: AaveDepositRow[];
  borrows: AaveBorrowRow[];
  /** Сводка по залогу и ликвидации (если есть долг). */
  collateralRisk: AaveCollateralRisk | null;
};

export type AaveCollateralRisk = {
  /** Самый рискованный залог (наименьший запас до ликвидации). */
  symbol: string;
  /** Все активы в залоге. */
  symbols: string[];
  currentPrice: number | null;
  liquidationPrice: number | null;
  dropToLiquidationPct: number | null;
  /** Падение всех залогов пропорционально до ликвидации. */
  portfolioDropPct: number | null;
};

const poolAbi = [
  {
    type: 'function',
    name: 'getUserAccountData',
    stateMutability: 'view',
    inputs: [{ name: 'user', type: 'address' }],
    outputs: [
      { name: 'totalCollateralBase', type: 'uint256' },
      { name: 'totalDebtBase', type: 'uint256' },
      { name: 'availableBorrowsBase', type: 'uint256' },
      { name: 'currentLiquidationThreshold', type: 'uint256' },
      { name: 'ltv', type: 'uint256' },
      { name: 'healthFactor', type: 'uint256' },
    ],
  },
] as const;

const providerAbi = [
  {
    type: 'function',
    name: 'getPriceOracle',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }],
  },
] as const;

const oracleAbi = [
  {
    type: 'function',
    name: 'getAssetPrice',
    stateMutability: 'view',
    inputs: [{ name: 'asset', type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
] as const;

const protocolDataProviderAbi = [
  {
    type: 'function',
    name: 'getAllReservesTokens',
    stateMutability: 'view',
    inputs: [],
    outputs: [
      {
        type: 'tuple[]',
        components: [
          { name: 'symbol', type: 'string' },
          { name: 'tokenAddress', type: 'address' },
        ],
      },
    ],
  },
  {
    type: 'function',
    name: 'getUserReserveData',
    stateMutability: 'view',
    inputs: [
      { name: 'asset', type: 'address' },
      { name: 'user', type: 'address' },
    ],
    outputs: [
      { name: 'currentATokenBalance', type: 'uint256' },
      { name: 'currentStableDebt', type: 'uint256' },
      { name: 'currentVariableDebt', type: 'uint256' },
      { name: 'principalStableDebt', type: 'uint256' },
      { name: 'scaledVariableDebt', type: 'uint256' },
      { name: 'stableBorrowRate', type: 'uint256' },
      { name: 'liquidityRate', type: 'uint256' },
      { name: 'stableRateLastUpdated', type: 'uint40' },
      { name: 'usageAsCollateralEnabled', type: 'bool' },
    ],
  },
  {
    type: 'function',
    name: 'getReserveData',
    stateMutability: 'view',
    inputs: [{ name: 'asset', type: 'address' }],
    outputs: [
      { name: 'unbacked', type: 'uint256' },
      { name: 'accruedToTreasuryScaled', type: 'uint256' },
      { name: 'totalAToken', type: 'uint256' },
      { name: 'totalStableDebt', type: 'uint256' },
      { name: 'totalVariableDebt', type: 'uint256' },
      { name: 'liquidityRate', type: 'uint256' },
      { name: 'variableBorrowRate', type: 'uint256' },
      { name: 'stableBorrowRate', type: 'uint256' },
      { name: 'averageStableBorrowRate', type: 'uint256' },
      { name: 'liquidityIndex', type: 'uint256' },
      { name: 'variableBorrowIndex', type: 'uint256' },
      { name: 'lastUpdateTimestamp', type: 'uint40' },
    ],
  },
  {
    type: 'function',
    name: 'getReserveConfigurationData',
    stateMutability: 'view',
    inputs: [{ name: 'asset', type: 'address' }],
    outputs: [
      { name: 'decimals', type: 'uint256' },
      { name: 'ltv', type: 'uint256' },
      { name: 'liquidationThreshold', type: 'uint256' },
      { name: 'liquidationBonus', type: 'uint256' },
      { name: 'reserveFactor', type: 'uint256' },
      { name: 'usageAsCollateralEnabled', type: 'bool' },
      { name: 'borrowingEnabled', type: 'bool' },
      { name: 'stableBorrowRateEnabled', type: 'bool' },
      { name: 'isActive', type: 'bool' },
      { name: 'isFrozen', type: 'bool' },
    ],
  },
] as const;

export function isValidAaveWallet(address: string): boolean {
  return isAddress(address.trim());
}

function baseToUsd(value: bigint): number {
  return Number(formatUnits(value, BASE_CURRENCY_DECIMALS));
}

function bpsToPct(value: bigint): number {
  return Number(value) / 100;
}

function parseHealthFactor(raw: bigint): number | null {
  if (raw >= HF_INFINITE || raw === 0n) return null;
  const hf = Number(formatUnits(raw, 18));
  if (!Number.isFinite(hf) || hf > 1_000_000) return null;
  return hf;
}

function rayToApyPercent(ray: bigint): number | null {
  if (ray <= 0n) return null;
  const rate = Number(ray) / Number(RAY);
  if (!Number.isFinite(rate) || rate <= 0) return null;
  const apy =
    Math.expm1(Number(SECONDS_PER_YEAR) * Math.log1p(rate / Number(SECONDS_PER_YEAR))) * 100;
  return Number.isFinite(apy) ? apy : null;
}

function tokenUsd(amount: bigint, decimals: number, price: bigint): number {
  if (amount <= 0n || price <= 0n) return 0;
  const value = (amount * price) / 10n ** BigInt(decimals);
  return Number(formatUnits(value, BASE_CURRENCY_DECIMALS));
}

function tokenAmount(amount: bigint, decimals: number): number {
  return Number(formatUnits(amount, decimals));
}

function sharePct(partUsd: number, totalUsd: number): number {
  if (totalUsd <= 0 || partUsd <= 0) return 0;
  return (partUsd / totalUsd) * 100;
}

/** Цена залога, при которой HF ≈ 1 (остальные залоги без изменений). */
function estimateCollateralLiquidationPrice(
  target: Pick<
    AaveDepositRow,
    'asset' | 'amount' | 'amountUsd' | 'liquidationThresholdPct' | 'isCollateral'
  >,
  collaterals: Pick<
    AaveDepositRow,
    'asset' | 'amountUsd' | 'liquidationThresholdPct' | 'isCollateral'
  >[],
  totalDebtUsd: number,
): number | null {
  if (!target.isCollateral || target.amount <= 0 || target.amountUsd <= 0 || totalDebtUsd <= 0) {
    return null;
  }
  const lt = target.liquidationThresholdPct / 100;
  if (lt <= 0) return null;

  let otherWeighted = 0;
  for (const c of collaterals) {
    if (!c.isCollateral) continue;
    if (c.asset === target.asset) continue;
    otherWeighted += c.amountUsd * (c.liquidationThresholdPct / 100);
  }

  const numerator = totalDebtUsd - otherWeighted;
  const liqPrice = numerator / (target.amount * lt);
  if (!Number.isFinite(liqPrice) || liqPrice <= 0) return null;
  return liqPrice;
}

function currentUnitPrice(amount: number, amountUsd: number): number | null {
  if (amount <= 0 || amountUsd <= 0) return null;
  const price = amountUsd / amount;
  return Number.isFinite(price) ? price : null;
}

function dropToLiquidationPct(currentPrice: number | null, liqPrice: number | null): number | null {
  if (currentPrice == null || liqPrice == null || currentPrice <= 0 || liqPrice >= currentPrice)
    return null;
  return ((currentPrice - liqPrice) / currentPrice) * 100;
}

function pickPrimaryCollateral(deposits: AaveDepositRow[]): AaveDepositRow | null {
  const collaterals = deposits.filter((d) => d.isCollateral && d.amountUsd > 0);
  if (collaterals.length === 0) return null;
  return collaterals.reduce((best, row) => (row.amountUsd > best.amountUsd ? row : best));
}

/** Залог с наименьшим запасом до ликвидации — самый рискованный. */
function portfolioLiquidationFactor(
  deposits: AaveDepositRow[],
  totalDebtUsd: number,
): number | null {
  if (totalDebtUsd <= 0) return null;

  let totalWeighted = 0;
  for (const deposit of deposits) {
    if (!deposit.isCollateral || deposit.amountUsd <= 0) continue;
    totalWeighted += deposit.amountUsd * (deposit.liquidationThresholdPct / 100);
  }
  if (totalWeighted <= totalDebtUsd) return null;

  const factor = totalDebtUsd / totalWeighted;
  if (!Number.isFinite(factor) || factor <= 0 || factor >= 1) return null;
  return factor;
}

function applyLiquidationEstimates(deposits: AaveDepositRow[], totalDebtUsd: number): void {
  const factor = portfolioLiquidationFactor(deposits, totalDebtUsd);

  for (const deposit of deposits) {
    deposit.currentPrice = currentUnitPrice(deposit.amount, deposit.amountUsd);
    if (totalDebtUsd <= 0 || !deposit.isCollateral) continue;

    let liqPrice = estimateCollateralLiquidationPrice(deposit, deposits, totalDebtUsd);
    let dropPct = dropToLiquidationPct(deposit.currentPrice, liqPrice);

    if ((dropPct == null || liqPrice == null) && factor != null && deposit.currentPrice != null) {
      liqPrice = deposit.currentPrice * factor;
      dropPct = (1 - factor) * 100;
    }

    deposit.liquidationPrice = liqPrice;
    deposit.dropToLiquidationPct = dropPct;
  }
}

function buildCollateralRisk(
  deposits: AaveDepositRow[],
  totalDebtUsd: number,
): AaveCollateralRisk | null {
  if (totalDebtUsd <= 0) return null;

  const symbols = deposits.filter((d) => d.isCollateral && d.amountUsd > 0).map((d) => d.symbol);
  if (symbols.length === 0) return null;

  const factor = portfolioLiquidationFactor(deposits, totalDebtUsd);
  const portfolioDropPct = factor != null ? (1 - factor) * 100 : null;
  const riskiest = pickRiskiestCollateral(deposits) ?? pickPrimaryCollateral(deposits);
  if (!riskiest) return null;

  return {
    symbol: riskiest.symbol,
    symbols,
    currentPrice: riskiest.currentPrice,
    liquidationPrice: riskiest.liquidationPrice,
    dropToLiquidationPct: riskiest.dropToLiquidationPct ?? portfolioDropPct,
    portfolioDropPct,
  };
}

function pickRiskiestCollateral(deposits: AaveDepositRow[]): AaveDepositRow | null {
  const collaterals = deposits.filter(
    (d) => d.isCollateral && d.dropToLiquidationPct != null && d.dropToLiquidationPct >= 0,
  );
  if (collaterals.length === 0) return pickPrimaryCollateral(deposits);
  return collaterals.reduce((best, row) =>
    (row.dropToLiquidationPct ?? Infinity) < (best.dropToLiquidationPct ?? Infinity) ? row : best,
  );
}

/** Short UI message — viem dumps full Request body / Docs URL which floods the panel. */
export function formatAaveLoadError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const firstLine = raw.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? raw;
  if (/HTTP request failed|fetch failed|Failed to fetch|ECONNRESET|ETIMEDOUT|timeout/i.test(raw)) {
    return 'Сеть AAVE временно недоступна (RPC). Нажмите «Показать» или подождите автообновление.';
  }
  if (firstLine.length > 180) return `${firstLine.slice(0, 177)}…`;
  return firstLine;
}

export function createAavePublicClient(marketId: AaveMarketId): PublicClient {
  const market = AAVE_MARKETS[marketId];
  const transports = market.rpcUrls.map((url) =>
    http(url, { timeout: 20_000, retryCount: 1, retryDelay: 250 }),
  );
  return createPublicClient({
    chain: market.chain,
    transport: fallback(transports, { rank: false }),
  });
}

export async function fetchAaveWalletSnapshot(
  marketId: AaveMarketId,
  wallet: string,
): Promise<AaveWalletSnapshot> {
  const market = AAVE_MARKETS[marketId];
  const user = getAddress(wallet.trim());
  const client = createAavePublicClient(marketId);

  const [accountData, oracleAddress, reserveTokens] = await Promise.all([
    client.readContract({
      address: market.pool,
      abi: poolAbi,
      functionName: 'getUserAccountData',
      args: [user],
    }),
    client.readContract({
      address: market.poolAddressesProvider,
      abi: providerAbi,
      functionName: 'getPriceOracle',
    }),
    client.readContract({
      address: market.protocolDataProvider,
      abi: protocolDataProviderAbi,
      functionName: 'getAllReservesTokens',
    }),
  ]);

  const summary: AaveAccountSummary = {
    totalCollateralUsd: baseToUsd(accountData[0]),
    totalDebtUsd: baseToUsd(accountData[1]),
    availableBorrowUsd: baseToUsd(accountData[2]),
    liquidationThresholdPct: bpsToPct(accountData[3]),
    ltvPct: bpsToPct(accountData[4]),
    healthFactor: parseHealthFactor(accountData[5]),
  };

  if (summary.totalCollateralUsd <= 0 && summary.totalDebtUsd <= 0) {
    return { marketId, wallet: user, summary, deposits: [], borrows: [], collateralRisk: null };
  }

  if (reserveTokens.length === 0) {
    return { marketId, wallet: user, summary, deposits: [], borrows: [], collateralRisk: null };
  }

  type UserReserveData = readonly [
    bigint,
    bigint,
    bigint,
    bigint,
    bigint,
    bigint,
    bigint,
    number,
    boolean,
  ];
  type ReserveData = readonly [
    bigint,
    bigint,
    bigint,
    bigint,
    bigint,
    bigint,
    bigint,
    bigint,
    bigint,
    bigint,
    bigint,
    number,
  ];
  type ReserveConfig = readonly [
    bigint,
    bigint,
    bigint,
    bigint,
    bigint,
    boolean,
    boolean,
    boolean,
    boolean,
    boolean,
  ];

  const reserveRows: Array<{
    token: (typeof reserveTokens)[number];
    userData: UserReserveData;
    config: ReserveConfig;
    reserveData: ReserveData;
    price: bigint;
  } | null> = new Array(reserveTokens.length).fill(null);

  const TOKENS_PER_BATCH = 10;
  for (let batchStart = 0; batchStart < reserveTokens.length; batchStart += TOKENS_PER_BATCH) {
    const batchTokens = reserveTokens.slice(batchStart, batchStart + TOKENS_PER_BATCH);
    const contracts = batchTokens.flatMap((token) => [
      {
        address: market.protocolDataProvider,
        abi: protocolDataProviderAbi,
        functionName: 'getUserReserveData' as const,
        args: [token.tokenAddress, user] as const,
      },
      {
        address: market.protocolDataProvider,
        abi: protocolDataProviderAbi,
        functionName: 'getReserveConfigurationData' as const,
        args: [token.tokenAddress] as const,
      },
      {
        address: market.protocolDataProvider,
        abi: protocolDataProviderAbi,
        functionName: 'getReserveData' as const,
        args: [token.tokenAddress] as const,
      },
      {
        address: oracleAddress,
        abi: oracleAbi,
        functionName: 'getAssetPrice' as const,
        args: [token.tokenAddress] as const,
      },
    ]);

    const results = await client.multicall({ contracts });
    batchTokens.forEach((token, index) => {
      const base = index * 4;
      const userResult = results[base];
      const configResult = results[base + 1];
      const reserveResult = results[base + 2];
      const priceResult = results[base + 3];
      if (
        userResult.status !== 'success' ||
        configResult.status !== 'success' ||
        reserveResult.status !== 'success' ||
        priceResult.status !== 'success'
      ) {
        return;
      }
      reserveRows[batchStart + index] = {
        token,
        userData: userResult.result as UserReserveData,
        config: configResult.result as ReserveConfig,
        reserveData: reserveResult.result as ReserveData,
        price: priceResult.result as bigint,
      };
    });
  }

  const deposits: AaveDepositRow[] = [];
  const borrows: AaveBorrowRow[] = [];

  for (const row of reserveRows) {
    if (!row) continue;
    const { token, userData, config, reserveData, price } = row;
    const decimals = Number(config[0]);
    const liquidationThresholdPct = bpsToPct(config[2]);

    const supplyRaw = userData[0];
    const stableDebtRaw = userData[1];
    const variableDebtRaw = userData[2];
    const stableBorrowRate = userData[5];
    const liquidityRate = reserveData[5];
    const variableBorrowRate = reserveData[6];
    const usageAsCollateral = userData[8];

    const supplyAmount = tokenAmount(supplyRaw, decimals);
    const debtAmount = tokenAmount(stableDebtRaw + variableDebtRaw, decimals);
    const supplyUsd = tokenUsd(supplyRaw, decimals, price);
    const debtUsd = tokenUsd(stableDebtRaw + variableDebtRaw, decimals, price);

    if (supplyAmount > 0) {
      deposits.push({
        asset: token.tokenAddress,
        symbol: token.symbol,
        amount: supplyAmount,
        amountUsd: supplyUsd,
        sharePct: sharePct(supplyUsd, summary.totalCollateralUsd),
        apyPct: rayToApyPercent(liquidityRate),
        isCollateral: usageAsCollateral,
        liquidationThresholdPct,
        currentPrice: null,
        liquidationPrice: null,
        dropToLiquidationPct: null,
      });
    }

    if (debtAmount > 0) {
      const borrowRateRay =
        stableDebtRaw > 0n && variableDebtRaw === 0n ? stableBorrowRate : variableBorrowRate;
      borrows.push({
        asset: token.tokenAddress,
        symbol: token.symbol,
        amount: debtAmount,
        amountUsd: debtUsd,
        sharePct: sharePct(debtUsd, summary.totalDebtUsd),
        apyPct: rayToApyPercent(borrowRateRay),
        collateralSymbol: null,
        collateralSymbols: [],
        collateralLiquidationPrice: null,
        dropToLiquidationPct: null,
      });
    }
  }

  deposits.sort((a, b) => b.amountUsd - a.amountUsd);
  borrows.sort((a, b) => b.amountUsd - a.amountUsd);

  if (summary.totalDebtUsd > 0) {
    applyLiquidationEstimates(deposits, summary.totalDebtUsd);
  } else {
    for (const deposit of deposits) {
      deposit.currentPrice = currentUnitPrice(deposit.amount, deposit.amountUsd);
    }
  }

  const collateralRisk = buildCollateralRisk(deposits, summary.totalDebtUsd);

  if (borrows.length > 0 && collateralRisk) {
    for (const borrow of borrows) {
      borrow.collateralSymbols = collateralRisk.symbols;
      borrow.collateralSymbol = collateralRisk.symbol;
      borrow.collateralLiquidationPrice = collateralRisk.liquidationPrice;
      borrow.dropToLiquidationPct = collateralRisk.dropToLiquidationPct;
    }
  }

  return { marketId, wallet: user, summary, deposits, borrows, collateralRisk };
}

export function formatHealthFactor(hf: number | null): string {
  if (hf == null) return '∞';
  if (hf >= 100) return '>100';
  return hf.toFixed(2);
}

export function healthFactorTone(hf: number | null): 'success' | 'warning' | 'danger' | 'muted' {
  if (hf == null) return 'success';
  if (hf >= 2) return 'success';
  if (hf >= 1.5) return 'warning';
  if (hf >= 1) return 'danger';
  return 'danger';
}

export function formatApyPct(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(2)}%`;
}

export function formatPct(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '—';
  return `${value.toFixed(1)}%`;
}

export function formatDropToLiquidation(value: number | null): string {
  if (value == null || !Number.isFinite(value) || value < 0) return '—';
  return `−${value.toFixed(1)}%`;
}
