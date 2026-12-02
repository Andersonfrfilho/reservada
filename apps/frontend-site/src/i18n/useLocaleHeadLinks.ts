// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

import { buildLocalePath, SITE_LOCALES, type SiteLocale } from '../../../api/src/shared/i18n/siteLocales';
import { CURRENT_LOCALE, SITE_ROOT_PATH } from './currentLocale';

const HEAD_LINK_SELECTOR = 'link[data-locale-head]';

// The server writes canonical and hreflang links for the first page; in-app navigation keeps them pointing at the current page.
export function useLocaleHeadLinks(): void {
  const { pathname } = useLocation();
  useEffect(() => {
    const urlOf = (locale: SiteLocale): string => `${window.location.origin}${buildLocalePath({ basePath: SITE_ROOT_PATH, locale, path: pathname })}`;
    document.querySelectorAll<HTMLLinkElement>(HEAD_LINK_SELECTOR).forEach((link) => {
      const target = link.dataset['localeHead'];
      if (target === 'canonical') link.href = urlOf(CURRENT_LOCALE);
      else if (target === 'x-default') link.href = urlOf('pt-BR');
      else if ((SITE_LOCALES as readonly string[]).includes(target ?? '')) link.href = urlOf(target as SiteLocale);
    });
  }, [pathname]);
}
