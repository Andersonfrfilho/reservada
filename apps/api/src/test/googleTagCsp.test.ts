// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { PANEL_CONTENT_SECURITY_POLICY, SITE_CONTENT_SECURITY_POLICY } from '@/infra/http/securityHeaders.constant';

function directive(policy: string, name: string): string {
  return policy.split('; ').find((entry) => entry.startsWith(`${name} `)) ?? '';
}

describe('Content-Security-Policy and the Google tag', () => {
  test('the public site may load Tag Manager and send to Analytics, and nothing inline', () => {
    for (const name of ['script-src', 'connect-src']) {
      expect(directive(SITE_CONTENT_SECURITY_POLICY, name)).toContain('https://www.googletagmanager.com');
    }
    expect(directive(SITE_CONTENT_SECURITY_POLICY, 'connect-src')).toContain('https://*.google-analytics.com');
    expect(directive(SITE_CONTENT_SECURITY_POLICY, 'script-src')).not.toContain('unsafe-inline');
  });

  test('the site may send Ads conversions; the panel gets none of those hosts', () => {
    for (const name of ['img-src', 'connect-src']) {
      expect(directive(SITE_CONTENT_SECURITY_POLICY, name)).toContain('https://googleads.g.doubleclick.net');
      expect(directive(SITE_CONTENT_SECURITY_POLICY, name)).toContain('https://www.googleadservices.com');
    }
    expect(PANEL_CONTENT_SECURITY_POLICY).not.toMatch(/googleads|googleadservices|doubleclick|pagead/);
  });

  test('the panel never loads a tag: no Tag Manager or Analytics source anywhere', () => {
    expect(PANEL_CONTENT_SECURITY_POLICY).not.toMatch(/googletagmanager|google-analytics|analytics\.google/);
    expect(directive(PANEL_CONTENT_SECURITY_POLICY, 'script-src')).toBe("script-src 'self'");
  });
});
