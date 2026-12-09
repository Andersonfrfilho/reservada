// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { CONTEXT_KEY, FLOW_ACTION } from '@/modules/whatsapp/flows/botFlows.constant';
import { createEmailActions } from '@/modules/whatsapp/flows/emailActions';
import { emailQuestionNodes } from '@/modules/whatsapp/flows/emailNodes';
import type { BotTexts } from '@/modules/whatsapp/flows/flowNodes';

type ActionArguments = Parameters<ReturnType<typeof createEmailActions>[string]>[0];

const run = async (whatsappNumber: string) => {
  const action = createEmailActions({ database: {} as never })[FLOW_ACTION.REQUIRE_SITE_CHAT_EMAIL];
  return action?.({ session: { companyId: 'tenant', whatsappNumber }, context: {}, node: {} } as unknown as ActionArguments);
};

describe('e-mail on the site chat (the way the payment link reaches the guest)', () => {
  test('"Pular" is refused on the site chat and accepted on WhatsApp and in the guest area', async () => {
    expect((await run('090000000001'))?.context?.[CONTEXT_KEY.CHECK_PASSED]).toBe(false);
    expect((await run('5534999991234'))?.context?.[CONTEXT_KEY.CHECK_PASSED]).toBe(true);
    expect((await run('090100000001'))?.context?.[CONTEXT_KEY.CHECK_PASSED]).toBe(true);
  });

  test('the skip answer goes through the gate: a refusal says why and asks again, an acceptance leaves the e-mail empty', () => {
    const texts = new Proxy({}, { get: (_target, key) => `{{botText_${String(key)}}}` }) as BotTexts;
    const nodes = emailQuestionNodes({ id: 'em', texts, next: 'after' });
    expect(JSON.stringify(nodes['em_ask'])).toContain('em_skip');
    expect(JSON.stringify(nodes['em_skip'])).toContain(FLOW_ACTION.REQUIRE_SITE_CHAT_EMAIL);
    expect(JSON.stringify(nodes['em_skip_gate'])).toContain('em_skipped');
    expect(JSON.stringify(nodes['em_skip_gate'])).toContain('em_required');
    expect(JSON.stringify(nodes['em_required'])).toContain('em_ask');
    expect(JSON.stringify(nodes['em_skipped'])).toContain('after');
  });
});
