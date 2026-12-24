import type { HTMLAttributes } from 'react';

type WebviewElementProps = HTMLAttributes<HTMLElement> & {
  src?: string;
  partition?: string;
  allowpopups?: boolean;
  preload?: string;
  httpreferrer?: string;
};

declare global {
  namespace JSX {
    interface IntrinsicElements {
      webview: WebviewElementProps;
    }
  }
}

export {};