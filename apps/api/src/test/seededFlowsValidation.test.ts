// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { DEFAULT_FLOW_EDITOR_LABELS, validateGraph } from '@adatechnology/conversations-ui/flows';
import type { FlowGraphData } from '@adatechnology/meta-whatsapp-contracts';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { BOT_LABELS, BOT_LABEL_KEYS } from '@/modules/bot/shared/botLabels.constant';
import { botTextVariable } from '@/modules/notification/templates.constant';

import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

let context: TestContext;
let ownerToken: string;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, 30_000);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

// Same examples the panel passes to FlowsWorkspace (`pages/bot/FlowsTab.tsx`).
const VARIABLE_EXAMPLES = {
  nameButtonTitle: 'Maria Aparecida', botText_menu_button: 'Ver opções', botText_language_button: 'Language / Idioma',
  ...Object.fromEntries(BOT_LABEL_KEYS.map((key) => [botTextVariable(key), BOT_LABELS[key]['pt-BR']])),
};

// The panel's flow editor runs this same validator on open: an error there blocks the owner's first save.
describe('flows published by the seed pass the flow editor validator', () => {
  test('every seeded graph has no error and no warning', async () => {
    const summaries = dataOf<{ key: string }[]>((await context.request({ method: 'GET', path: '/v1/flows', token: ownerToken })).body);
    expect(summaries.length).toBeGreaterThanOrEqual(10);
    const problems: string[] = [];
    for (const { key } of summaries) {
      const graph = dataOf<FlowGraphData>((await context.request({ method: 'GET', path: `/v1/flows/${key}`, token: ownerToken })).body);
      const issues = validateGraph(graph, DEFAULT_FLOW_EDITOR_LABELS.validation, { variableExamples: VARIABLE_EXAMPLES });
      problems.push(...issues.map((issue) => `${key}: ${issue.severity}: ${issue.message}`));
    }
    expect(problems).toEqual([]);
  });
});
