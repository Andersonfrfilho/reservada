// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState } from 'react';

import { CURRENT_LOCALE } from '../i18n/currentLocale';
import { fetchSiteConfig } from '../lib/tenant';
import { registerCaptchaReset, setCaptchaToken } from './captchaToken';

const TURNSTILE_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

type TurnstileApi = {
  readonly render: (element: HTMLElement, options: Record<string, unknown>) => string;
  readonly reset: (widgetId: string) => void;
  readonly remove: (widgetId: string) => void;
};

declare global {
  interface Window { turnstile?: TurnstileApi }
}

let scriptPromise: Promise<TurnstileApi> | undefined;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile missing')));
    script.onerror = () => {
      scriptPromise = undefined;
      reject(new Error('turnstile failed to load'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

// Cloudflare Turnstile on the booking form, only when the deploy turned it on (site-config `captchaSiteKey`). Without it nothing loads.
export function CaptchaField() {
  const container = useRef<HTMLDivElement>(null);
  const [siteKey, setSiteKey] = useState<string | null>(null);

  useEffect(() => {
    let isActive = true;
    void fetchSiteConfig().then((config) => { if (isActive) setSiteKey(config.captchaSiteKey ?? null); }).catch(() => undefined);
    return () => { isActive = false; };
  }, []);

  useEffect(() => {
    const element = container.current;
    if (siteKey === null || element === null) return undefined;
    let widgetId: string | undefined;
    let api: TurnstileApi | undefined;
    let isActive = true;
    void loadTurnstile().then((loaded) => {
      if (!isActive) return;
      api = loaded;
      widgetId = loaded.render(element, {
        sitekey: siteKey,
        language: CURRENT_LOCALE.toLowerCase(),
        callback: (token: string) => setCaptchaToken(token),
        'expired-callback': () => setCaptchaToken(undefined),
        'error-callback': () => setCaptchaToken(undefined),
      });
      registerCaptchaReset(() => { if (widgetId !== undefined) loaded.reset(widgetId); });
    }).catch(() => undefined);
    return () => {
      isActive = false;
      setCaptchaToken(undefined);
      registerCaptchaReset(undefined);
      if (api && widgetId !== undefined) api.remove(widgetId);
    };
  }, [siteKey]);

  if (siteKey === null) return null;
  return <div className="captcha-field" ref={container} />;
}
