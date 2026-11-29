// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useSiteName } from '../../context/SiteContext';
import { t } from '../../i18n/messages';
import { tNodes } from '../../i18n/tNodes';
import { ADA_WEBSITE_URL, SITE_ASSET_PREFIX } from '../../lib/constants';

// White-label variant of the prototype (ada-branding rule: client copyright, Ada on the second line).
export function AdaAttribution(): ReactNode {
  const siteName = useSiteName();
  const year = new Date().getFullYear();
  return (
    <div className="ada-attribution">
      <img className="ada-attribution-mark" src={`${SITE_ASSET_PREFIX}icons/ada-technology.png`} alt="" aria-hidden="true" width="96" height="86" />
      <span className="ada-attribution-text">
        <span>{t('showcase.attribution.rights', { year: String(year), siteName })}</span>
        <span>
          {tNodes('showcase.attribution.platform', { link: <a href={ADA_WEBSITE_URL} target="_blank" rel="noreferrer">Ada Technology</a> })}
        </span>
      </span>
    </div>
  );
}
