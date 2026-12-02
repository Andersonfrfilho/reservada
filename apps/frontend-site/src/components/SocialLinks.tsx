// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { SocialLinks as SocialLinksData } from '../api/types';
import { useSiteName } from '../context/SiteContext';
import { t } from '../i18n/messages';
import { useAttributionCode } from '../hooks/useAttributionCode';
import { trackWhatsAppClick } from '../lib/tracking';
import { appendWhatsAppText, buildWhatsAppText } from '../lib/whatsappText';
import { resolveSocialUrl, SOCIAL_LABELS, SOCIAL_ORDER } from '../lib/socialLinks';
import { SocialIcon } from './SocialIcon';

// One group with every profile the company filled in (WhatsApp included, as wa.me of the company number).
export function SocialLinks({ links }: { links: SocialLinksData }): ReactNode {
  const siteName = useSiteName();
  const code = useAttributionCode();
  const entries = SOCIAL_ORDER.flatMap((network) => {
    const resolved = resolveSocialUrl(network, links[network]);
    return resolved === undefined ? [] : [{ network, url: network === 'whatsapp' ? appendWhatsAppText(resolved, buildWhatsAppText({ code })) : resolved }];
  });
  if (entries.length === 0) return null;
  return (
    <div className="footer-group" data-preview-field="socialLinks">
      <h2 className="footer-group-title">{t('site.social.follow', { siteName })}</h2>
      <ul className="footer-links">
        {entries.map(({ network, url }) => (
          <li key={network}>
            <a className="footer-link" href={url} onClick={network === 'whatsapp' ? trackWhatsAppClick : undefined} target="_blank" rel="noreferrer" aria-label={t('site.social.networkOf', { network: SOCIAL_LABELS[network], siteName })} data-tip={t('site.social.networkOf', { network: SOCIAL_LABELS[network], siteName })}>
              <SocialIcon network={network} />
              <span>{SOCIAL_LABELS[network]}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
