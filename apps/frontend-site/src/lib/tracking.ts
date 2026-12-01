// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ADS_ID_PATTERN, GOOGLE_EVENT, installGoogleTag, pickGoogleTag, trackAdsConversion, trackGoogleEvent, trackGooglePageView, type GoogleTag } from './googleTracking';

type TrackerWindow = Window & {
  fbq?: (...args: unknown[]) => void;
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};

const SAFE_ID_PATTERN = /^[A-Za-z0-9_-]{4,40}$/;
let hasLoaded = false;
let googleTag: GoogleTag | undefined;
let adsId: string | undefined;
let adsLabels: Readonly<Record<string, string>> = {};

export type TrackerIds = {
  readonly metaPixelId: string | null;
  readonly googleTagId: string | null;
  readonly googleTagManagerId?: string | null | undefined;
  readonly googleAdsId?: string | null | undefined;
  readonly googleAdsConversionLabels?: Readonly<Record<string, string>> | undefined;
};

export type ConversionEvent = {
  readonly name: (typeof GOOGLE_EVENT)[keyof typeof GOOGLE_EVENT];
  // Meta standard event for the same action; the Pixel and the server API share `eventId` so Meta counts it once.
  readonly metaEvent: 'Contact' | 'Lead';
  readonly eventId: string;
  readonly contentCategory?: string;
};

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

export function loadTrackers(ids: TrackerIds): void {
  if (hasLoaded) return;
  hasLoaded = true;
  const target = window as TrackerWindow;
  if (ids.metaPixelId !== null && SAFE_ID_PATTERN.test(ids.metaPixelId)) loadMetaPixel(ids.metaPixelId, target);
  googleTag = pickGoogleTag({ measurementId: ids.googleTagId, containerId: ids.googleTagManagerId, adsId: ids.googleAdsId });
  adsId = ids.googleAdsId && ADS_ID_PATTERN.test(ids.googleAdsId) ? ids.googleAdsId : undefined;
  adsLabels = ids.googleAdsConversionLabels ?? {};
  if (googleTag !== undefined) installGoogleTag({ target, tag: googleTag, adsId, loadScript: appendScript });
}

// A virtual page view for each route the visitor reaches (the SPA never reloads); a no-op until the tag was loaded after consent.
export function trackPageView(pathname: string): void {
  trackGooglePageView({ target: window as TrackerWindow, tag: googleTag, origin: window.location.origin, pathname, title: document.title });
}

export function newMarketingEventId(): string {
  return crypto.randomUUID();
}

// One call per conversion: GA4/dataLayer event, Ads conversion (when a label is mapped) and Pixel event, all with the same id. Silent until trackers load after consent.
export function trackConversion(event: ConversionEvent): void {
  const target = window as TrackerWindow;
  const metaData = event.contentCategory === undefined ? {} : { content_category: event.contentCategory };
  target.fbq?.('track', event.metaEvent, metaData, { eventID: event.eventId });
  trackGoogleEvent({ target, tag: googleTag, name: event.name, eventId: event.eventId });
  trackAdsConversion({ target, tag: googleTag, adsId, label: adsLabels[event.name], eventId: event.eventId });
}

export function trackReservationRequest(eventId: string): void {
  trackConversion({ name: GOOGLE_EVENT.RESERVATION_REQUEST, metaEvent: 'Lead', eventId, contentCategory: 'reservation' });
}

export function trackOrderSent(eventId: string): void {
  trackConversion({ name: GOOGLE_EVENT.ORDER_SENT, metaEvent: 'Lead', eventId, contentCategory: 'order' });
}

export function trackWhatsAppClick(): void {
  trackConversion({ name: GOOGLE_EVENT.WHATSAPP_CLICK, metaEvent: 'Contact', eventId: newMarketingEventId() });
}

export function trackCouponRequest(): void {
  trackGoogleEvent({ target: window as TrackerWindow, tag: googleTag, name: GOOGLE_EVENT.COUPON_REQUEST });
}
