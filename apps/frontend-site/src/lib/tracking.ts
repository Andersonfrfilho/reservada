// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
type TrackerWindow = Window & {
  fbq?: (...args: unknown[]) => void;
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};

const SAFE_ID_PATTERN = /^[A-Za-z0-9_-]{4,40}$/;
let hasLoaded = false;

function appendScript(source: string): void {
  const script = document.createElement('script');
  script.async = true;
  script.src = source;
  document.head.appendChild(script);
}

type FacebookPixel = {
  (...args: unknown[]): void;
  push: unknown;
  loaded: boolean;
  version: string;
  queue: unknown[][];
  callMethod?: (...args: unknown[]) => void;
};

function loadMetaPixel(pixelId: string, target: TrackerWindow): void {
  const pixel: FacebookPixel = Object.assign(
    (...args: unknown[]): void => {
      if (pixel.callMethod) pixel.callMethod(...args);
      else pixel.queue.push(args);
    },
    { push: undefined as unknown, loaded: true, version: '2.0', queue: [] as unknown[][] },
  );
  pixel.push = pixel;
  target.fbq = pixel;
  target.fbq('init', pixelId);
  target.fbq('track', 'PageView');
  appendScript('https://connect.facebook.net/en_US/fbevents.js');
}

function loadGoogleTag(tagId: string, target: TrackerWindow): void {
  const layer: unknown[] = target.dataLayer ?? [];
  target.dataLayer = layer;
  target.gtag = function gtag(): void {
    layer.push(arguments);
  };
  target.gtag('js', new Date());
  target.gtag('config', tagId);
  appendScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tagId)}`);
}

export function loadTrackers(ids: { metaPixelId: string | null; googleTagId: string | null }): void {
  if (hasLoaded) return;
  hasLoaded = true;
  const target = window as TrackerWindow;
  if (ids.metaPixelId !== null && SAFE_ID_PATTERN.test(ids.metaPixelId)) loadMetaPixel(ids.metaPixelId, target);
  if (ids.googleTagId !== null && SAFE_ID_PATTERN.test(ids.googleTagId)) loadGoogleTag(ids.googleTagId, target);
}

export function trackLead(): void {
  const target = window as TrackerWindow;
  target.fbq?.('track', 'Lead');
  target.gtag?.('event', 'generate_lead');
}
