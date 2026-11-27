// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { GA4_ID_PATTERN, GOOGLE_EVENT, GTM_ID_PATTERN, installGoogleTag, pickGoogleTag, trackGoogleEvent, trackGooglePageView, type GoogleTarget } from './googleTracking';

function layerCommands(target: GoogleTarget): unknown[][] {
  return (target.dataLayer ?? []).map((entry) => (Array.isArray(entry) || (typeof entry === 'object' && entry !== null && 'length' in entry) ? Array.from(entry as ArrayLike<unknown>) : [entry]));
}

describe('Google tag IDs', () => {
  test('accepts only GA4 measurement IDs and GTM containers, in upper case', () => {
    expect(GA4_ID_PATTERN.test('G-ABCD1234')).toBe(true);
    for (const invalid of ['G-', 'g-abcd1234', 'GTM-ABCD123', 'AW-1234567', 'G-<b>', '']) expect(GA4_ID_PATTERN.test(invalid)).toBe(false);
    expect(GTM_ID_PATTERN.test('GTM-ABC1234')).toBe(true);
    for (const invalid of ['GTM-', 'GTM-abc1234', 'G-ABCD1234', 'GTM-ABC 123']) expect(GTM_ID_PATTERN.test(invalid)).toBe(false);
  });

  test('the container wins over the measurement ID; an invalid or empty ID loads nothing', () => {
    expect(pickGoogleTag({ measurementId: 'G-ABCD1234', containerId: 'GTM-ABC1234' })).toEqual({ kind: 'gtm', id: 'GTM-ABC1234' });
    expect(pickGoogleTag({ measurementId: 'G-ABCD1234', containerId: '' })).toEqual({ kind: 'ga4', id: 'G-ABCD1234' });
    expect(pickGoogleTag({ measurementId: 'bad', containerId: null })).toBeUndefined();
    expect(pickGoogleTag({})).toBeUndefined();
  });
});

describe('Consent Mode v2 and loading', () => {
  test('starts every storage denied, then grants only analytics, before the script is requested', () => {
    const target: GoogleTarget = {};
    const order: string[] = [];
    installGoogleTag({ target, tag: { kind: 'ga4', id: 'G-ABCD1234' }, loadScript: (source) => order.push(`script:${source}`) });
    const commands = layerCommands(target);
    expect(commands[0]).toEqual(['consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied', wait_for_update: 500 }]);
    expect(commands[1]).toEqual(['consent', 'update', { analytics_storage: 'granted' }]);
    expect(commands.some((command) => command[0] === 'config' && command[1] === 'G-ABCD1234')).toBe(true);
    expect(JSON.stringify(commands)).toContain('"send_page_view":false');
    expect(order).toEqual(['script:https://www.googletagmanager.com/gtag/js?id=G-ABCD1234']);
  });

  test('a container starts GTM with the same consent commands first', () => {
    const target: GoogleTarget = {};
    const sources: string[] = [];
    installGoogleTag({ target, tag: { kind: 'gtm', id: 'GTM-ABC1234' }, loadScript: (source) => sources.push(source) });
    expect(layerCommands(target)[0]?.slice(0, 2)).toEqual(['consent', 'default']);
    expect(JSON.stringify(target.dataLayer)).toContain('gtm.js');
    expect(sources).toEqual(['https://www.googletagmanager.com/gtm.js?id=GTM-ABC1234']);
  });
});

describe('events', () => {
  test('without a loaded tag nothing is sent and no data layer is created (consent not given)', () => {
    const target: GoogleTarget = {};
    trackGooglePageView({ target, tag: undefined, origin: 'https://x.test', pathname: '/produtos', title: 'Produtos' });
    trackGoogleEvent({ target, tag: undefined, name: GOOGLE_EVENT.COUPON_REQUEST });
    expect(target.dataLayer).toBeUndefined();
  });

  test('page views carry the path only, never a query string', () => {
    const target: GoogleTarget = {};
    installGoogleTag({ target, tag: { kind: 'ga4', id: 'G-ABCD1234' }, loadScript: () => undefined });
    trackGooglePageView({ target, tag: { kind: 'ga4', id: 'G-ABCD1234' }, origin: 'https://x.test', pathname: '/conta', title: 'Conta' });
    const last = layerCommands(target).at(-1);
    expect(last).toEqual(['event', 'page_view', { page_path: '/conta', page_location: 'https://x.test/conta', page_title: 'Conta' }]);
    expect(JSON.stringify(last)).not.toContain('?');
  });

  test('conversion events carry a name and nothing else, for GA4 and for the container', () => {
    const ga4: GoogleTarget = {};
    installGoogleTag({ target: ga4, tag: { kind: 'ga4', id: 'G-ABCD1234' }, loadScript: () => undefined });
    trackGoogleEvent({ target: ga4, tag: { kind: 'ga4', id: 'G-ABCD1234' }, name: GOOGLE_EVENT.RESERVATION_REQUEST });
    expect(layerCommands(ga4).at(-1)).toEqual(['event', 'reservation_request_sent', {}]);
    const gtm: GoogleTarget = {};
    installGoogleTag({ target: gtm, tag: { kind: 'gtm', id: 'GTM-ABC1234' }, loadScript: () => undefined });
    trackGoogleEvent({ target: gtm, tag: { kind: 'gtm', id: 'GTM-ABC1234' }, name: GOOGLE_EVENT.COUPON_REQUEST });
    expect(gtm.dataLayer?.at(-1)).toEqual({ event: 'coupon_requested' });
  });
});
