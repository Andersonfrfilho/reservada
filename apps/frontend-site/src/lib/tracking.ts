// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { GOOGLE_EVENT, installGoogleTag, pickGoogleTag, trackGoogleEvent, trackGooglePageView, type GoogleTag } from './googleTracking';

type TrackerWindow = Window & {
  fbq?: (...args: unknown[]) => void;
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};

const SAFE_ID_PATTERN = /^[A-Za-z0-9_-]{4,40}$/;
let hasLoaded = false;
let googleTag: GoogleTag | undefined;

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

export function loadTrackers(ids: { metaPixelId: string | null; googleTagId: string | null; googleTagManagerId?: string | null }): void {
  if (hasLoaded) return;
  hasLoaded = true;
  const target = window as TrackerWindow;
  if (ids.metaPixelId !== null && SAFE_ID_PATTERN.test(ids.metaPixelId)) loadMetaPixel(ids.metaPixelId, target);
  googleTag = pickGoogleTag({ measurementId: ids.googleTagId, containerId: ids.googleTagManagerId });
  if (googleTag !== undefined) installGoogleTag({ target, tag: googleTag, loadScript: appendScript });
}

// A virtual page view for each route the visitor reaches (the SPA never reloads); a no-op until the tag was loaded after consent.
export function trackPageView(pathname: string): void {
  trackGooglePageView({ target: window as TrackerWindow, tag: googleTag, origin: window.location.origin, pathname, title: document.title });
}

export function trackLead(): void {
  const target = window as TrackerWindow;
  target.fbq?.('track', 'Lead');
  trackGoogleEvent({ target, tag: googleTag, name: GOOGLE_EVENT.RESERVATION_REQUEST });
}

export function trackCouponRequest(): void {
  trackGoogleEvent({ target: window as TrackerWindow, tag: googleTag, name: GOOGLE_EVENT.COUPON_REQUEST });
}
