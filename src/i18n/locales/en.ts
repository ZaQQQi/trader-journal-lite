import type { Messages } from './ru';
import { messagesApp } from './en/messagesApp';
import { messagesTools } from './en/messagesTools';
import { messagesSettings } from './en/messagesSettings';
import { messagesAuth } from './en/messagesAuth';
import { messagesTrading } from './en/messagesTrading';
import { messagesScreens } from './en/messagesScreens';
import { messagesMonitor } from './en/messagesMonitor';
import { messagesLayouts } from './en/messagesLayouts';
import { messagesLite } from './en/messagesLite';

export const en: Messages = {
  ...messagesApp,
  ...messagesTools,
  ...messagesSettings,
  ...messagesAuth,
  ...messagesTrading,
  ...messagesScreens,
  ...messagesMonitor,
  ...messagesLayouts,
  ...messagesLite,
};
