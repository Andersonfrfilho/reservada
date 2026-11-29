// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { UnsafeEmailTemplateError, renderEmailHtml } from '@/modules/mail/emailRenderer';
import { buildMailTemplateDefinitions as buildMailDefinitions } from '@/modules/mail/mailTemplateDefinitions';
import { MAIL_TEMPLATE_KEY } from '@/modules/mail/mail.constant';
import { buildButtonsHtml, buildFooterHtml, buildMailContact, buildReservationListHtml, buildSummaryCardHtml, buildSystemHtmlVariables } from '@/modules/mail/mailLayout';
import { assertTemplateDefinitions, findUnsafeEmailHtml } from '@adatechnology/notification-contracts';

const HOSTILE = '<script>alert(1)</script><img src=x onerror=alert(1)>"&';
const definitions = buildMailDefinitions();

function hostilePayload(definition: (typeof definitions)[number]): Record<string, string> {
  const payload: Record<string, string> = {};
  for (const variable of definition.variables) payload[variable.name] = variable.kind === 'attachment' ? '' : HOSTILE;
  payload['logoHtml'] = '<table data-system="logo"></table>';
  payload['buttonHtml'] = '<table data-system="button"></table>';
  payload['footerHtml'] = '<table data-system="footer"></table>';
  payload['summaryCardHtml'] = '<table data-system="summary"></table>';
  payload['mealsOfferHtml'] = '<table data-system="meals"></table>';
  payload['arrivalsTableHtml'] = '<table data-system="arrivals"></table>';
  payload['departuresTableHtml'] = '<table data-system="departures"></table>';
  return payload;
}


describe('e-mail models', () => {
  test('there is one model per e-mail the product sends, all valid for the module', () => {
    expect(definitions.filter((definition) => definition.locale === 'pt-BR')).toHaveLength(23);
    expect(definitions).toHaveLength(23 + 13 * 3);
    expect(() => assertTemplateDefinitions(definitions)).not.toThrow();
    for (const definition of definitions) {
      expect(findUnsafeEmailHtml(definition.body)).toEqual([]);
      expect(definition.channel).toBe('email');
      expect(definition.body).toContain('{{logoHtml}}');
      expect(definition.body).toContain('{{footerHtml}}');
      expect(definition.body).toContain(`lang="${definition.locale}"`);
      expect(definition.body).toContain('name="color-scheme" content="light"');
      expect(definition.body).toContain('@media only screen and (max-width: 620px)');
      expect(definition.body).toContain('<h1');
      expect(definition.body).toContain('display:none;font-size:1px');
      expect(definition.body).not.toMatch(/<(img|script)\b/i);
      expect(definition.body).not.toMatch(/<(script|iframe|form)\b|var\(|display:\s*(flex|grid)/i);
    }
  });

  test('every guest-facing model has an English, Spanish and Chinese variant that uses exactly the same placeholders', () => {
    const placeholders = (body: string): string[] => [...new Set([...body.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1] ?? ''))].sort();
    const sources = definitions.filter((definition) => definition.locale === 'pt-BR' && definitions.some((other) => other.key === definition.key && other.locale === 'en'));
    expect(sources).toHaveLength(13);
    for (const source of sources) {
      for (const locale of ['en', 'es', 'zh-CN']) {
        const variant = definitions.find((definition) => definition.key === source.key && definition.locale === locale);
        expect(variant).toBeDefined();
        expect(placeholders(variant?.body ?? '')).toEqual(placeholders(source.body));
        if (locale !== 'es') expect(variant?.subject).not.toBe(source.subject);
        expect(variant?.label).toContain('(');
      }
    }
    expect(definitions.some((definition) => definition.key.startsWith('mail.staff.') && definition.locale !== 'pt-BR')).toBe(false);
  });

  test.each(definitions.map((definition) => [definition.key, definition] as const))('%s renders with the values escaped and the system HTML intact', (_key, definition) => {
    const rendered = renderEmailHtml({ body: definition.body, subject: definition.subject ?? '', channel: 'email', locale: 'pt-BR', payload: hostilePayload(definition) });
    expect(rendered.html).toContain('data-system="logo"');
    expect(rendered.html).toContain('data-system="footer"');
    if (definition.body.includes('{{summaryCardHtml}}')) expect(rendered.html).toContain('data-system="summary"');
    expect(rendered.html).not.toContain('<script');
    expect(rendered.html).not.toMatch(/<img[^>]*onerror/i);
    expect(rendered.html).toContain('&lt;script&gt;');
    expect(rendered.title).not.toContain('\n');
    expect(rendered.body).not.toContain('<table');
    expect(rendered.body.length).toBeGreaterThan(0);
  });

  test('a model edited into something unsafe is refused, never sent', () => {
    expect(() => renderEmailHtml({ body: '<p onclick="x()">oi</p>', channel: 'email', locale: 'pt-BR', payload: {} })).toThrow(UnsafeEmailTemplateError);
    expect(() => renderEmailHtml({ body: '<script>1</script>', channel: 'email', locale: 'pt-BR', payload: {} })).toThrow(UnsafeEmailTemplateError);
  });

  test('values come out as text and cannot add system HTML by naming it', () => {
    const rendered = renderEmailHtml({ body: '<p>{{guestFirstName}}</p>{{logoHtml}}', channel: 'email', locale: 'pt-BR', payload: { guestFirstName: '{{logoHtml}}<b>', logoHtml: '<i>logo</i>' } });
    expect(rendered.html).toBe('<p>{{logoHtml}}&lt;b&gt;</p><i>logo</i>');
  });
});

describe('e-mail blocks built by the system', () => {
  const HOSTILE_VALUES = { reservationCode: HOSTILE, packageName: HOSTILE, reservationDates: HOSTILE, guestsCount: '3', guestName: HOSTILE, previousDates: HOSTILE, priceFromText: HOSTILE };

  test('the summary card escapes every value and shows weekday dates, people, code and the status pill', () => {
    const html = buildSummaryCardHtml({ templateKey: MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CONFIRMED, brandColor: '#2f5d4a', values: { reservationCode: 'RES-2031', packageName: 'Chalé', reservationDates: 'sáb, 12/12/2026 a seg, 14/12/2026', guestsCount: '3', priceFromText: 'a partir de R$ 450,00' } });
    expect(html).toContain('RES-2031');
    expect(html).toContain('Courier New');
    expect(html).toContain('sáb, 12/12/2026 a seg, 14/12/2026');
    expect(html).toContain('3 pessoas');
    expect(html).toContain('a partir de R$ 450,00');
    expect(html).toContain('Confirmada');
    expect(html).not.toMatch(/var\(|display:\s*(flex|grid)/);
    const hostile = buildSummaryCardHtml({ templateKey: MAIL_TEMPLATE_KEY.STAFF_GUEST_RESCHEDULED, brandColor: '#2f5d4a', values: HOSTILE_VALUES });
    expect(hostile).not.toContain('<script');
    expect(hostile).not.toMatch(/<img[^>]*onerror/i);
    expect(hostile).toContain('&lt;script&gt;');
    expect(hostile).toContain('line-through');
  });

  test('the button is bulletproof (VML for Outlook), refuses non-http links and picks a readable text colour', () => {
    const html = buildButtonsHtml({ buttons: [{ label: 'Abrir "agora"', url: 'https://x.test/a?b=1&c=2' }, { label: 'Outro', url: 'javascript:alert(1)' }], brandColor: '#2f5d4a' });
    expect(html).toContain('<v:roundrect');
    expect(html).toContain('<w:anchorlock/>');
    expect(html).toContain('href="https://x.test/a?b=1&amp;c=2"');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('color:#ffffff');
    expect(buildButtonsHtml({ buttons: [{ label: 'Ir', url: 'https://x.test' }], brandColor: '#f5d142' })).toContain('color:#16231d');
    expect(buildButtonsHtml({ buttons: [{ label: 'Ir', url: 'https://x.test' }], brandColor: '#2f5d4a', showRawLink: true })).toContain('copie e cole');
    expect(buildButtonsHtml({ buttons: [], brandColor: '#2f5d4a' })).toBe('');
  });

  test('the footer carries the company contact, the legal line and the platform attribution, escaped', () => {
    const contact = buildMailContact({ siteUrl: 'https://site.test/', siteSettings: { socialLinks: { whatsapp: '5511912345678', instagram: 'https://instagram.com/x' }, cityLabel: '<b>Cidade</b>', location: { routeUrl: 'https://maps.test/r' } } as never });
    const html = buildFooterHtml({ tenantName: 'Pousada <Exemplo>', kind: 'guest', brandColor: '#2f5d4a', contact, year: 2031 });
    expect(html).toContain('+55 (11) 91234-5678');
    expect(html).toContain('https://wa.me/5511912345678');
    expect(html).toContain('Como chegar');
    expect(html).toContain('Instagram');
    expect(html).toContain('&lt;b&gt;Cidade&lt;/b&gt;');
    expect(html).toContain('Pousada &lt;Exemplo&gt;');
    expect(html).toContain('© 2031');
    expect(html).toContain('Plataforma Reservada — uma solução ');
    expect(html).toContain('https://adatechnology.com.br');
    const staff = buildFooterHtml({ tenantName: 'X', kind: 'staff', brandColor: '#2f5d4a', contact, year: 2031 });
    expect(staff).toContain('Aviso interno');
    expect(staff).not.toContain('wa.me');
  });

  test('the footer shows the full company address linked to the configured route, else to a Google Maps search, escaped', () => {
    const address = { street: 'Rua <A>', streetNumber: '12', complement: '', district: 'Centro', city: 'Cidade', state: 'SP', postalCode: '12345678' };
    const withRoute = buildMailContact({ siteUrl: 'https://site.test/', address, siteSettings: { socialLinks: {}, location: { routeUrl: 'https://maps.test/r' } } as never });
    expect(withRoute.addressText).toBe('Rua <A>, 12, Centro, Cidade/SP, CEP 12345-678');
    const routeHtml = buildFooterHtml({ tenantName: 'X', kind: 'guest', brandColor: '#2f5d4a', contact: withRoute, year: 2031 });
    expect(routeHtml).toContain('href="https://maps.test/r"');
    expect(routeHtml).toContain('Rua &lt;A&gt;, 12, Centro, Cidade/SP, CEP 12345-678');
    const withSearch = buildMailContact({ siteUrl: 'https://site.test/', address, siteSettings: { socialLinks: {} } as never });
    expect(buildFooterHtml({ tenantName: 'X', kind: 'guest', brandColor: '#2f5d4a', contact: withSearch, year: 2031 }))
      .toContain('https://www.google.com/maps/search/?api=1&amp;query=Rua%20%3CA%3E');
    const empty = buildMailContact({ siteUrl: undefined, address: { ...address, street: '', streetNumber: '', district: '', city: '', state: '', postalCode: '' }, siteSettings: { socialLinks: {} } as never });
    expect(empty.addressText).toBeUndefined();
  });

  test('the daily list escapes names and says so when empty', () => {
    expect(buildReservationListHtml([{ code: 'RES-1', guestName: HOSTILE, packageName: null, guests: 2 }])).toContain('&lt;script&gt;');
    expect(buildReservationListHtml([])).toContain('Nenhuma.');
  });

  test('every model with a card or lists renders with the real builders and keeps the new blocks', () => {
    for (const definition of definitions) {
      const values = Object.fromEntries(definition.variables.map((variable) => [variable.name, variable.example ?? '']));
      const system = buildSystemHtmlVariables({ templateKey: definition.key, tenantName: 'Pousada Exemplo', brandColor: '#2f5d4a', logo: { kind: 'initials' }, buttons: [{ label: 'Abrir', url: 'https://x.test/a' }], values, year: 2031 });
      const rendered = renderEmailHtml({ body: definition.body, subject: definition.subject ?? '', channel: 'email', locale: 'pt-BR', payload: { ...values, ...system, arrivalsTableHtml: buildReservationListHtml([]), departuresTableHtml: buildReservationListHtml([]) } });
      expect(rendered.html).toContain('Plataforma Reservada');
      expect(rendered.html).toContain('<v:roundrect');
      expect(rendered.html).not.toContain('{{');
      expect(rendered.body).not.toContain('<');
      expect(rendered.body).not.toContain('&');
      if (definition.body.includes('{{summaryCardHtml}}')) expect(rendered.html).toContain('Reserva');
    }
  });
});
