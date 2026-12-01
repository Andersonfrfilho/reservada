// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Google tag (GA4 or Tag Manager) for the public site. It runs only after the visitor accepts the cookie banner, with Consent Mode v2
// starting denied and then granting analytics and ads storage together (the banner says so); events carry names and ids only, never contact data.
export const GA4_ID_PATTERN = /^G-[A-Z0-9]{4,20}$/;
export const GTM_ID_PATTERN = /^GTM-[A-Z0-9]{4,12}$/;
export const ADS_ID_PATTERN = /^AW-[0-9]{6,15}$/;
export const ADS_LABEL_PATTERN = /^[A-Za-z0-9_-]{6,40}$/;

const DENIED = 'denied';
const CONSENT_WAIT_MS = 500;

export const GOOGLE_EVENT = { WHATSAPP_CLICK: 'whatsapp_click', RESERVATION_REQUEST: 'reservation_request_sent', ORDER_SENT: 'order_sent', COUPON_REQUEST: 'coupon_requested' } as const;

export type GoogleTarget = { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };
export type GoogleTag = { readonly kind: 'ga4' | 'gtm' | 'ads'; readonly id: string };
export type GoogleTagInstall = { readonly target: GoogleTarget; readonly tag: GoogleTag; readonly adsId?: string | undefined; readonly loadScript: (source: string) => void };

// The container wins when both are set: it already carries GA4 when the owner wired it so, and two tags would count every visit twice.
export function pickGoogleTag(ids: { readonly measurementId?: string | null | undefined; readonly containerId?: string | null | undefined; readonly adsId?: string | null | undefined }): GoogleTag | undefined {
  if (ids.containerId && GTM_ID_PATTERN.test(ids.containerId)) return { kind: 'gtm', id: ids.containerId };
  if (ids.measurementId && GA4_ID_PATTERN.test(ids.measurementId)) return { kind: 'ga4', id: ids.measurementId };
  if (ids.adsId && ADS_ID_PATTERN.test(ids.adsId)) return { kind: 'ads', id: ids.adsId };
  return undefined;
}

function pushToLayer(target: GoogleTarget): (...args: unknown[]) => void {
  const layer: unknown[] = target.dataLayer ?? [];
  target.dataLayer = layer;
  // gtag.js and GTM read the `arguments` object itself, not an array copy of it.
  return function gtag(): void {
    // eslint-disable-next-line prefer-rest-params
    layer.push(arguments);
  };
}

export function installGoogleTag(params: GoogleTagInstall): void {
  const { target, tag } = params;
  const gtag = pushToLayer(target);
  target.gtag = gtag;
  gtag('consent', 'default', { ad_storage: DENIED, ad_user_data: DENIED, ad_personalization: DENIED, analytics_storage: DENIED, wait_for_update: CONSENT_WAIT_MS });
  gtag('consent', 'update', { analytics_storage: 'granted', ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted' });
  if (tag.kind === 'gtm') {
    target.dataLayer?.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
    params.loadScript(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tag.id)}`);
    return;
  }
  gtag('js', new Date());
  gtag('config', tag.id, { send_page_view: false });
  if (tag.kind === 'ga4' && params.adsId !== undefined && ADS_ID_PATTERN.test(params.adsId)) gtag('config', params.adsId);
  params.loadScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tag.id)}`);
}

function send(params: { readonly target: GoogleTarget; readonly tag: GoogleTag | undefined; readonly name: string; readonly data: Readonly<Record<string, string>> }): void {
  const { target, tag } = params;
  if (tag === undefined) return;
  if (tag.kind !== 'gtm') target.gtag?.('event', params.name, params.data);
  else target.dataLayer?.push({ event: params.name, ...params.data });
}

// Path only, never the query string: a link such as the account claim carries a one-use token there.
export function trackGooglePageView(params: { readonly target: GoogleTarget; readonly tag: GoogleTag | undefined; readonly origin: string; readonly pathname: string; readonly title: string }): void {
  send({ target: params.target, tag: params.tag, name: 'page_view', data: { page_path: params.pathname, page_location: `${params.origin}${params.pathname}`, page_title: params.title } });
}

export function trackGoogleEvent(params: { readonly target: GoogleTarget; readonly tag: GoogleTag | undefined; readonly name: string; readonly eventId?: string | undefined }): void {
  send({ target: params.target, tag: params.tag, name: params.name, data: params.eventId === undefined ? {} : { event_id: params.eventId } });
}

// Ads conversion only when the company mapped a label to the event; the event id doubles as transaction_id so the same conversion counts once.
export function trackAdsConversion(params: { readonly target: GoogleTarget; readonly tag: GoogleTag | undefined; readonly adsId: string | undefined; readonly label: string | undefined; readonly eventId: string }): void {
  const { tag, adsId, label } = params;
  if (tag === undefined || adsId === undefined || label === undefined || !ADS_ID_PATTERN.test(adsId) || !ADS_LABEL_PATTERN.test(label)) return;
  send({ target: params.target, tag, name: 'conversion', data: { send_to: `${adsId}/${label}`, transaction_id: params.eventId } });
}
