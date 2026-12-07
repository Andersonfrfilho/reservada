// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Cloudflare Turnstile, loaded only when a check needs it (the script is never on the page otherwise).
const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const TOKEN_TIMEOUT_MS = 15_000;

type TurnstileApi = {
  render(container: HTMLElement, options: { sitekey: string; appearance: 'interaction-only'; callback: (token: string) => void; 'error-callback': () => void }): string;
  remove(widgetId: string): void;
};

let loading: Promise<TurnstileApi> | undefined;

function loadTurnstile(): Promise<TurnstileApi> {
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const existing = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
    if (existing) { resolve(existing); return; }
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => {
      const api = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
      if (api) resolve(api); else reject(new Error('turnstile unavailable'));
    };
    script.onerror = () => { loading = undefined; reject(new Error('turnstile unavailable')); };
    document.head.appendChild(script);
  });
  return loading;
}

// One token per call (a token is single-use). The widget stays invisible unless Cloudflare needs the visitor to interact.
export async function getTurnstileToken(params: { readonly siteKey: string; readonly container: HTMLElement }): Promise<string> {
  const api = await loadTurnstile();
  return new Promise<string>((resolve, reject) => {
    let widgetId: string | undefined;
    const finish = (action: () => void): void => { window.clearTimeout(timer); if (widgetId !== undefined) api.remove(widgetId); action(); };
    const timer = window.setTimeout(() => finish(() => reject(new Error('turnstile timeout'))), TOKEN_TIMEOUT_MS);
    widgetId = api.render(params.container, {
      sitekey: params.siteKey, appearance: 'interaction-only',
      callback: (token) => finish(() => resolve(token)),
      'error-callback': () => finish(() => reject(new Error('turnstile error'))),
    });
  });
}
