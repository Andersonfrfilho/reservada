// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

type FakeWindow = { location: { origin: string }; fbq?: (...args: unknown[]) => void; dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };
type TrackingModule = typeof import('./tracking');

const scripts: string[] = [];
let fakeWindow: FakeWindow;
let counter = 0;

// Each test gets a fresh module: loadTrackers keeps "already loaded" state.
async function freshTracking(): Promise<TrackingModule> {
  counter += 1;
  return (await import(`./tracking.ts?case=${counter}`)) as TrackingModule;
}

function layer(): unknown[][] {
  return (fakeWindow.dataLayer ?? []).map((entry) => (typeof entry === 'object' && entry !== null && 'length' in entry ? Array.from(entry as ArrayLike<unknown>) : [entry]));
}

beforeEach(() => {
  scripts.length = 0;
  fakeWindow = { location: { origin: 'https://exemplo.test' } };
  Object.assign(globalThis, {
    window: fakeWindow,
    document: { title: 'Pousada Exemplo', createElement: () => ({}), head: { appendChild: (script: { src: string }) => scripts.push(script.src) } },
  });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'window');
  Reflect.deleteProperty(globalThis, 'document');
});

describe('trackers', () => {
  test('without any configured id nothing loads and conversions are silent', async () => {
    const tracking = await freshTracking();
    tracking.loadTrackers({ metaPixelId: null, googleTagId: null, googleTagManagerId: null, googleAdsId: null });
    tracking.trackWhatsAppClick();
    tracking.trackReservationRequest('e1');
    expect(scripts).toEqual([]);
    expect(fakeWindow.fbq).toBeUndefined();
    expect(fakeWindow.dataLayer).toBeUndefined();
  });

  test('one conversion reaches Meta and Google with the same event id, plus Ads when a label is mapped', async () => {
    const tracking = await freshTracking();
    tracking.loadTrackers({ metaPixelId: '1234567890', googleTagId: 'G-ABCD1234', googleAdsId: 'AW-1234567890', googleAdsConversionLabels: { reservation_request_sent: 'AbC-123_xyz' } });
    const sent: unknown[][] = [];
    fakeWindow.fbq = (...args) => sent.push(args);
    tracking.trackReservationRequest('event-1');
    expect(sent).toEqual([['track', 'Lead', { content_category: 'reservation' }, { eventID: 'event-1' }]]);
    const commands = layer();
    expect(commands).toContainEqual(['event', 'reservation_request_sent', { event_id: 'event-1' }]);
    expect(commands).toContainEqual(['event', 'conversion', { send_to: 'AW-1234567890/AbC-123_xyz', transaction_id: 'event-1' }]);
  });

  test('a WhatsApp click is Meta Contact with a generated id and no Ads conversion without a label', async () => {
    const tracking = await freshTracking();
    tracking.loadTrackers({ metaPixelId: '1234567890', googleTagId: 'G-ABCD1234', googleAdsId: 'AW-1234567890' });
    const sent: unknown[][] = [];
    fakeWindow.fbq = (...args) => sent.push(args);
    tracking.trackWhatsAppClick();
    const [, name, , options] = sent[0] ?? [];
    expect(name).toBe('Contact');
    expect((options as { eventID: string }).eventID).toMatch(/^[0-9a-f-]{36}$/);
    expect(layer().some((command) => command[1] === 'conversion')).toBe(false);
  });
});
