// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { DetailedHTMLProps, HTMLAttributes } from 'react';

// The SDK chat is a Web Component (`ada-chat-widget`); React passes these as plain attributes.
type ChatWidgetAttributes = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
  readonly 'api-base': string;
  readonly locale?: string;
  readonly 'header-title'?: string;
  readonly subtitle?: string;
  readonly 'launcher-label'?: string;
  readonly 'avatar-src'?: string;
  readonly 'session-id'?: string;
  readonly class?: string;
};

declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      'ada-chat-widget': ChatWidgetAttributes;
    }
  }
}
