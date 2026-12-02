// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { SiteLocale } from '../../../api/src/shared/i18n/siteLocales';

type LanguageFlagProps = { readonly locale: SiteLocale };

// Drawn flags: emoji flags do not render on Windows. Simplified shapes that stay readable at 20px.
const FLAG_DRAWINGS: Readonly<Record<SiteLocale, ReactNode>> = {
  'pt-BR': (
    <>
      <rect width="30" height="20" fill="#009c3b" />
      <path d="M15 2.5 27 10 15 17.5 3 10Z" fill="#ffdf00" />
      <circle cx="15" cy="10" r="4.6" fill="#002776" />
      <path d="M10.6 9.1c3-.7 6.2-.3 8.8 1.3" stroke="#fff" strokeWidth="0.9" fill="none" />
    </>
  ),
  en: (
    <>
      <rect width="30" height="20" fill="#fff" />
      {[0, 2, 4, 6, 8, 10, 12].map((stripe) => <rect key={stripe} y={(stripe * 20) / 13} width="30" height={20 / 13} fill="#b22234" />)}
      <rect width="13" height={(7 * 20) / 13} fill="#3c3b6e" />
      {[[2.5, 2], [6.5, 2], [10.5, 2], [4.5, 4.6], [8.5, 4.6], [2.5, 7.2], [6.5, 7.2], [10.5, 7.2]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="0.75" fill="#fff" />)}
    </>
  ),
  es: (
    <>
      <rect width="30" height="20" fill="#aa151b" />
      <rect y="5" width="30" height="10" fill="#f1bf00" />
    </>
  ),
  'zh-CN': (
    <>
      <rect width="30" height="20" fill="#de2910" />
      <path d="M5 2.6 6.1 5.9h3.5l-2.8 2 1.1 3.3L5 9.2l-2.9 2 1.1-3.3-2.8-2h3.5Z" fill="#ffde00" />
      {[[11, 2.2], [13, 4.2], [13, 7.2], [11, 9.2]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="0.9" fill="#ffde00" />)}
    </>
  ),
};

export function LanguageFlag({ locale }: LanguageFlagProps): ReactNode {
  return (
    <svg className="language-flag" viewBox="0 0 30 20" aria-hidden="true" focusable="false">
      {FLAG_DRAWINGS[locale]}
    </svg>
  );
}
