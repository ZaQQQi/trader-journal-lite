/** Injected at build/dev time from root package.json via Vite `define`. */
declare const __APP_VERSION__: string;

export const APP_VERSION = __APP_VERSION__;
export const APP_VERSION_LABEL = `ver ${APP_VERSION}`;
export const APP_PRODUCT_NAME = 'Trader Journal Lite';
export const APP_ICON_URL = '/app-icon.png?v=2';
export const APP_AUTHOR_LABEL = 'Trader Journal Lite';