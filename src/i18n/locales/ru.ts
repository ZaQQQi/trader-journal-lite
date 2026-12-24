import { messagesApp } from './ru/messagesApp';
import { messagesTools } from './ru/messagesTools';
import { messagesSettings } from './ru/messagesSettings';
import { messagesAuth } from './ru/messagesAuth';
import { messagesTrading } from './ru/messagesTrading';
import { messagesScreens } from './ru/messagesScreens';
import { messagesMonitor } from './ru/messagesMonitor';
import { messagesLayouts } from './ru/messagesLayouts';
import { messagesLite } from './ru/messagesLite';

export const ru = {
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

/** Widen string literals so `en` can satisfy the same key tree. */
type DeepStringify<T> = T extends string
  ? string
  : T extends ReadonlyArray<infer U>
    ? ReadonlyArray<DeepStringify<U>>
    : T extends object
      ? { [K in keyof T]: DeepStringify<T[K]> }
      : T;

export type Messages = DeepStringify<typeof ru>;
