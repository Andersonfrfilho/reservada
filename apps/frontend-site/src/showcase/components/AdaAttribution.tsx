// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useSiteName } from '../../context/SiteContext';
import { ADA_WEBSITE_URL } from '../../lib/constants';

// White-label variant of docs/preview/assets/ada-attribution.js (ada-branding rule: client copyright, Ada on the second line).
export function AdaAttribution(): ReactNode {
  const siteName = useSiteName();
  const year = new Date().getFullYear();
  return (
    <div className="ada-attribution">
      <img className="ada-attribution-mark" src={`${import.meta.env.BASE_URL}icons/ada-technology.png`} alt="" aria-hidden="true" width="96" height="86" />
      <span className="ada-attribution-text">
        <span>© {year} {siteName}. Todos os direitos reservados.</span>
        <span>
          Plataforma Reservada — uma solução{' '}
          <a href={ADA_WEBSITE_URL} target="_blank" rel="noreferrer">Ada Technology</a>
        </span>
      </span>
    </div>
  );
}
