// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { buildSitePath } from '../lib/constants';
import { t } from '../i18n/messages';
import { readMotionMs } from '../lib/motion';

type CookieBannerProps = {
  readonly hasTrackers: boolean;
  readonly onDecide: (choice: 'accepted' | 'declined') => void;
};

export function CookieBanner({ hasTrackers, onDecide }: CookieBannerProps): ReactNode {
  const [isClosing, setIsClosing] = useState(false);

  function handleDecide(choice: 'accepted' | 'declined'): void {
    if (isClosing) return;
    setIsClosing(true);
    window.setTimeout(() => onDecide(choice), readMotionMs('--motion-fast'));
  }

  return (
    <section className={isClosing ? 'cookie-banner is-closing' : 'cookie-banner'} aria-labelledby="cookie-banner-title">
      <div>
        <h2 id="cookie-banner-title">{t('site.cookies.title')}</h2>
        <p>
          {hasTrackers
            ? t('site.cookies.withTrackers')
            : t('site.cookies.withoutTrackers')}
          {' '}<a href={buildSitePath('/privacidade')}>{t('site.cookies.privacyPolicy')}</a>.
        </p>
      </div>
      <div className="cookie-actions">
        <button type="button" className="btn btn-ghost" onClick={() => handleDecide('declined')}>
          {t('site.cookies.decline')}
        </button>
        <button type="button" className="btn btn-primary" onClick={() => handleDecide('accepted')}>
          {t('site.cookies.accept')}
        </button>
      </div>
    </section>
  );
}
