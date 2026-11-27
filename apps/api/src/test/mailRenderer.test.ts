// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { UnsafeEmailTemplateError, renderEmailHtml } from '@/modules/mail/emailRenderer';
import { buildMailTemplateDefinitions as buildMailDefinitions } from '@/modules/mail/mailTemplateDefinitions';
import { assertTemplateDefinitions, findUnsafeEmailHtml } from '@adatechnology/notification-contracts';

const HOSTILE = '<script>alert(1)</script><img src=x onerror=alert(1)>"&';
const definitions = buildMailDefinitions();

function hostilePayload(definition: (typeof definitions)[number]): Record<string, string> {
  const payload: Record<string, string> = {};
  for (const variable of definition.variables) payload[variable.name] = variable.kind === 'attachment' ? '' : HOSTILE;
  payload['logoHtml'] = '<table data-system="logo"></table>';
  payload['buttonHtml'] = '<table data-system="button"></table>';
  payload['footerHtml'] = '<table data-system="footer"></table>';
  return payload;
}


describe('e-mail models', () => {
  test('there is one model per e-mail the product sends, all valid for the module', () => {
    expect(definitions).toHaveLength(13);
    expect(() => assertTemplateDefinitions(definitions)).not.toThrow();
    for (const definition of definitions) {
      expect(findUnsafeEmailHtml(definition.body)).toEqual([]);
      expect(definition.channel).toBe('email');
      expect(definition.body).toContain('{{logoHtml}}');
      expect(definition.body).not.toMatch(/<(script|iframe|form)\b|var\(|display:\s*(flex|grid)/i);
    }
  });

  test.each(definitions.map((definition) => [definition.key, definition] as const))('%s renders with the values escaped and the system HTML intact', (_key, definition) => {
    const rendered = renderEmailHtml({ body: definition.body, subject: definition.subject ?? '', channel: 'email', locale: 'pt-BR', payload: hostilePayload(definition) });
    expect(rendered.html).toContain('data-system="logo"');
    expect(rendered.html).toContain('data-system="footer"');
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
