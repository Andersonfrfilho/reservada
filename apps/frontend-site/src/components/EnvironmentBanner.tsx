// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useLayoutEffect, useRef, type ReactNode } from 'react';

import { useSite } from '../context/SiteContext';
import { t } from '../i18n/messages';

const OFFSET_PROPERTY = '--environment-banner-height';

// Shown on every deploy that is not production; it pushes the page down and keeps the sticky headers below it.
export function EnvironmentBanner(): ReactNode {
  const state = useSite();
  const text = state.status === 'ready' && state.environment !== 'production' ? t('site.environmentBanner') : undefined;
  const bannerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = bannerRef.current;
    if (!element) return undefined;
    const publishHeight = (): void => document.documentElement.style.setProperty(OFFSET_PROPERTY, `${element.offsetHeight}px`);
    publishHeight();
    const observer = new ResizeObserver(publishHeight);
    observer.observe(element);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty(OFFSET_PROPERTY);
    };
  }, [text]);

  if (!text) return null;
  return <div ref={bannerRef} className="environment-banner" role="status" data-testid="environment-banner">{text}</div>;
}
