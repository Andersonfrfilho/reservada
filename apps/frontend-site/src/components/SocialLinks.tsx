// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { SocialLinks as SocialLinksData } from '../api/types';
import { useSiteName } from '../context/SiteContext';
import { resolveSocialUrl, SOCIAL_LABELS, SOCIAL_ORDER } from '../lib/socialLinks';
import { SocialIcon } from './SocialIcon';

// WhatsApp is the page's floating button, not a second link here.
export function SocialLinks({ links }: { links: SocialLinksData }): ReactNode {
  const siteName = useSiteName();
  const entries = SOCIAL_ORDER.flatMap((network) => {
    const url = network === 'whatsapp' ? undefined : resolveSocialUrl(network, links[network]);
    return url === undefined ? [] : [{ network, url }];
  });
  if (entries.length === 0) return null;
  return (
    <div className="footer-group" data-preview-field="socialLinks">
      <h2 className="footer-group-title">Siga {siteName}</h2>
      <ul className="footer-links">
        {entries.map(({ network, url }) => (
          <li key={network}>
            <a className="footer-link" href={url} target="_blank" rel="noreferrer" aria-label={`${SOCIAL_LABELS[network]} de ${siteName}`} data-tip={`${SOCIAL_LABELS[network]} de ${siteName}`}>
              <SocialIcon network={network} />
              <span>{SOCIAL_LABELS[network]}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
