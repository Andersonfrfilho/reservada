// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useSiteIdentity } from '../context/SiteContext';
import { t } from '../i18n/messages';
import { readMotionMs } from '../lib/motion';
import { SocialIcon } from './SocialIcon';

const COPY_FEEDBACK_MS = 2500;
const COPIED_TOAST_VISIBLE_MS = 1500;

export function ShareButtons(): ReactNode {
  const { name, cityLabel } = useSiteIdentity();
  const shareMessage = cityLabel === '' ? t('site.share.messageWithoutCity', { name }) : t('site.share.message', { name, cityLabel });
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [isToastLeaving, setIsToastLeaving] = useState(false);
  const timers = useRef<number[]>([]);
  const pageUrl = window.location.href.split('#')[0] ?? window.location.href;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`${shareMessage} ${pageUrl}`)}`;
  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(pageUrl)}`;

  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), []);

  function schedule(callback: () => void, delayMs: number): void {
    timers.current.push(window.setTimeout(callback, delayMs));
  }

  async function handleCopyClick(): Promise<void> {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current = [];
    setIsToastLeaving(false);
    try {
      await navigator.clipboard.writeText(pageUrl);
      setCopyState('copied');
      schedule(() => setIsToastLeaving(true), COPIED_TOAST_VISIBLE_MS);
      schedule(() => setCopyState('idle'), COPIED_TOAST_VISIBLE_MS + readMotionMs('--motion-fast'));
    } catch {
      setCopyState('failed');
      schedule(() => setCopyState('idle'), COPY_FEEDBACK_MS);
    }
  }

  return (
    <div className="footer-group">
      <h2 className="footer-group-title">{t('site.share.title')}</h2>
      <ul className="footer-links">
        <li>
          <a className="footer-link" href={whatsappUrl} target="_blank" rel="noreferrer" aria-label={t('site.share.whatsapp')} data-tip={t('site.share.whatsapp')}>
            <SocialIcon network="whatsapp" />
            <span>WhatsApp</span>
          </a>
        </li>
        <li>
          <a className="footer-link" href={facebookUrl} target="_blank" rel="noreferrer" aria-label={t('site.share.facebook')} data-tip={t('site.share.facebook')}>
            <SocialIcon network="facebook" />
            <span>Facebook</span>
          </a>
        </li>
        <li>
          <button type="button" className="footer-link" onClick={() => void handleCopyClick()}>
            {copyState === 'copied' ? (
              <svg className="icon copy-done" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
                <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ) : (
              <svg className="icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
                <rect x="8.5" y="8.5" width="12" height="12" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
                <path d="M15.5 5.5v-.5a2 2 0 0 0-2-2H6a2.5 2.5 0 0 0-2.5 2.5v7.5a2 2 0 0 0 2 2H6" fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
            )}
            <span>{t('site.share.copyLink')}</span>
          </button>
        </li>
      </ul>
      <p className="share-feedback" role="status">
        {copyState === 'failed' && t('site.share.copyFailed')}
      </p>
      {copyState === 'copied' && <div className={isToastLeaving ? 'toast is-leaving' : 'toast'} role="status">{t('site.share.copied')}</div>}
    </div>
  );
}
