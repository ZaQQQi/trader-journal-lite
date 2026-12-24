export const messagesLite = {
  developer: {
    liteSubtitle: 'Public build with demo data and Lite limits.',
  },
  lite: {
    pro: {
      badge: 'Available in Trader Journal Pro',
      generic: {
        title: 'Trader Journal Pro feature',
        desc: 'This section is part of the full Trader Journal Pro edition.',
      },
      dashboardBlock: 'Block “{id}”',
      chartGrid: 'A 4-pane chart grid is available in Trader Journal Pro.',
      multiCharts: 'More than two charts at once requires Trader Journal Pro.',
      walletOrders: { title: 'Wallet orders', desc: 'Exchange and DEX order history — Pro only.' },
      exchangeImport: {
        title: 'Exchange import',
        desc: 'Import fills from Binance, Bybit, and more — Pro only.',
      },
      myWallet: { title: 'My wallets', desc: 'Address watchlists and sync — Pro only.' },
      hyperWallet: { title: 'Hyper wallet', desc: 'Advanced Hyperliquid wallet tools — Pro only.' },
      monitorDash: { title: 'Monitor', desc: 'Risk and position monitoring — Pro only.' },
      whiteBird: { title: 'WhiteBird', desc: 'WhiteBird integration — Pro only.' },
      walletActivity: { title: 'Wallet activity', desc: 'On-chain activity — Pro only.' },
      whaleMonitor: { title: 'Whale monitor', desc: 'Large wallet tracking — Pro only.' },
      cashflow: { title: 'Cashflow', desc: 'Deposits, withdrawals, wallet PnL — Pro only.' },
      landingMarkets: { title: 'Landing markets', desc: 'Lending rates and venues — Pro only.' },
      liquidateFun: { title: 'Liquidate.fun', desc: 'Liquidation heatmaps — Pro only.' },
      observation: { title: 'Observation', desc: 'Server-side observation — Pro only.' },
      paperBots: { title: 'Paper bots', desc: 'Paper trading bots — Pro only.' },
    },
    limits: {
      trades: 'Lite supports up to {max} trades. Upgrade to Trader Journal Pro for more.',
      tradesImport: 'Import trimmed: Lite keeps at most {max} trades ({room} added).',
      spot: 'Lite supports up to {max} spot entries. Pro removes this cap.',
      priceAlerts: 'Lite supports up to {max} price alert rules. More in Pro.',
      notepad: 'Lite supports up to {max} notepad entries. Pro removes this cap.',
    },
    demo: {
      title: 'Empty journal',
      hint: 'Load sample BTC, ETH, SOL, and GOLD trades with no real addresses.',
      load: 'Load demo data',
      dismiss: 'Not now',
    },
  },
};