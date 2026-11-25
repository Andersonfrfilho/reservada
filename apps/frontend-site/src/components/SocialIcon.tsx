// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { SocialNetwork } from '../lib/socialLinks';

const PATHS: Readonly<Record<SocialNetwork, ReactNode>> = {
  instagram: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="17.2" cy="6.8" r="1.2" fill="currentColor" />
    </>
  ),
  facebook: (
    <path
      fill="currentColor"
      d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H8v3h2.5V21h3z"
    />
  ),
  tiktok: (
    <path
      fill="currentColor"
      d="M16.5 3h-3v12.2a2.7 2.7 0 1 1-2.7-2.7c.3 0 .5 0 .8.1V9.5a5.8 5.8 0 1 0 5 5.7V8.6a6.6 6.6 0 0 0 3.9 1.3V6.9A3.9 3.9 0 0 1 16.5 3z"
    />
  ),
  youtube: (
    <>
      <rect x="2.5" y="5.5" width="19" height="13" rx="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <path fill="currentColor" d="M10 9.2v5.6l4.8-2.8z" />
    </>
  ),
  whatsapp: (
    <>
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        d="M12 3.2a8.8 8.8 0 0 0-7.6 13.2L3.2 20.8l4.5-1.2A8.8 8.8 0 1 0 12 3.2z"
      />
      <path
        fill="currentColor"
        d="M9 7.9c-.3 0-.7.3-.9.8-.3 1 .2 2.3 1.6 3.8 1.4 1.5 2.8 2.2 3.9 2 .6-.1 1-.6 1.1-1l-.1-.4-1.6-.8c-.3-.1-.5.1-.7.4l-.3.4c-.9-.4-1.8-1.3-2.2-2.2l.4-.4c.2-.2.3-.4.2-.7l-.7-1.6c-.1-.2-.3-.3-.5-.3H9z"
      />
    </>
  ),
};

export function SocialIcon({ network }: { network: SocialNetwork }): ReactNode {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
      {PATHS[network]}
    </svg>
  );
}
