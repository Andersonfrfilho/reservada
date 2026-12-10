// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { forWidget } from '@/modules/siteChat/siteChatTranscript';

describe('the text the site widget shows', () => {
  test('the WhatsApp code block becomes bold, and other text is left alone', () => {
    expect(forWidget('```RES-UU8HD```')).toBe('*RES-UU8HD*');
    expect(forWidget('Código: ```RES-1``` e *negrito*')).toBe('Código: *RES-1* e *negrito*');
    expect(forWidget('Sem blocos')).toBe('Sem blocos');
  });
});
