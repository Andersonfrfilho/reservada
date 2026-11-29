// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { buildShareLinks, type ShareNetwork } from '@adatechnology/content-ui';

import { BrandIcon, type BrandName } from '../components/BrandIcon';
import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';

const COPY_FEEDBACK_MS = 2500;
const NETWORK_LABELS: Readonly<Record<ShareNetwork, string>> = { whatsapp: 'WhatsApp', facebook: 'Facebook', x: 'X', linkedin: 'LinkedIn' };

type PostShareProps = { readonly url: string; readonly title: string };

// The one share block of a post: official brand logos, icon-only with name in aria-label and tooltip.
export function PostShare({ url, title }: PostShareProps): ReactNode {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function handleCopyClick(): Promise<void> {
    window.clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(url);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
    timer.current = window.setTimeout(() => setCopyState('idle'), COPY_FEEDBACK_MS);
  }

  return (
    <section className="news-share" aria-labelledby="news-share-title">
      <h2 id="news-share-title">{t('news.share.title')}</h2>
      <ul className="news-share-list">
        {buildShareLinks({ url, title }).map(({ network, href }) => {
          const label = t('news.share.on', { network: NETWORK_LABELS[network] });
          return (
            <li key={network}>
              <a className="news-share-button" href={href} target="_blank" rel="noreferrer" aria-label={label} data-tip={label}>
                <BrandIcon brand={network satisfies BrandName} />
              </a>
            </li>
          );
        })}
        <li>
          <button type="button" className="news-share-button" aria-label={t('news.share.copyLink')} data-tip={t('news.share.copyLink')} onClick={() => void handleCopyClick()}>
            <Icon name={copyState === 'copied' ? 'check' : 'copy'} />
          </button>
        </li>
      </ul>
      <p className="share-feedback" role="status">
        {copyState === 'copied' && t('news.share.copied')}
        {copyState === 'failed' && t('news.share.copyFailed')}
      </p>
    </section>
  );
}
