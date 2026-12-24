import type { AppView } from '@/appView';

export type ProViewMeta = {
  titleKey: string;
  descriptionKey: string;
};

export const PRO_VIEW_META: Partial<Record<AppView, ProViewMeta>> = {
  walletOrders: {
    titleKey: 'lite.pro.walletOrders.title',
    descriptionKey: 'lite.pro.walletOrders.desc',
  },
  exchangeImport: {
    titleKey: 'lite.pro.exchangeImport.title',
    descriptionKey: 'lite.pro.exchangeImport.desc',
  },
  myWallet: {
    titleKey: 'lite.pro.myWallet.title',
    descriptionKey: 'lite.pro.myWallet.desc',
  },
  hyperWallet: {
    titleKey: 'lite.pro.hyperWallet.title',
    descriptionKey: 'lite.pro.hyperWallet.desc',
  },
  monitorDash: {
    titleKey: 'lite.pro.monitorDash.title',
    descriptionKey: 'lite.pro.monitorDash.desc',
  },
  whiteBird: {
    titleKey: 'lite.pro.whiteBird.title',
    descriptionKey: 'lite.pro.whiteBird.desc',
  },
  walletActivity: {
    titleKey: 'lite.pro.walletActivity.title',
    descriptionKey: 'lite.pro.walletActivity.desc',
  },
  whaleMonitor: {
    titleKey: 'lite.pro.whaleMonitor.title',
    descriptionKey: 'lite.pro.whaleMonitor.desc',
  },
  cashflow: {
    titleKey: 'lite.pro.cashflow.title',
    descriptionKey: 'lite.pro.cashflow.desc',
  },
  landingMarkets: {
    titleKey: 'lite.pro.landingMarkets.title',
    descriptionKey: 'lite.pro.landingMarkets.desc',
  },
  liquidateFun: {
    titleKey: 'lite.pro.liquidateFun.title',
    descriptionKey: 'lite.pro.liquidateFun.desc',
  },
  observation: {
    titleKey: 'lite.pro.observation.title',
    descriptionKey: 'lite.pro.observation.desc',
  },
  paperBots: {
    titleKey: 'lite.pro.paperBots.title',
    descriptionKey: 'lite.pro.paperBots.desc',
  },
};

export function proViewMeta(view: AppView): ProViewMeta {
  return (
    PRO_VIEW_META[view] ?? {
      titleKey: 'lite.pro.generic.title',
      descriptionKey: 'lite.pro.generic.desc',
    }
  );
}