// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FlowNodeData } from '@adatechnology/meta-whatsapp-contracts';

import type { BotSettingsService } from '@/modules/bot/botSettings.service';
import { MENU_OPTION_ACTION } from '@/modules/bot/shared/menuActions.constant';

import type { WhatsAppModule } from './whatsappModule';

// Placeholder graphs so the pipeline answers end-to-end; the real flows are seeded by T1.2.
export const FLOW_KEY = { MAIN: 'main', MENU: 'menu', RELEASED: 'released' } as const;

const MENU_NODE = 'menu';
const HANDOFF_NODE = 'handoff';
const NOT_READY_NODE = 'not_ready';
const HANDOFF_KEYWORDS = ['atendente', 'humano', 'humana'];
const NOT_READY_TEXT = 'Essa parte ainda está sendo preparada 🌱 Escolha outra opção, ou fale com a nossa equipe.';

type Texts = Awaited<ReturnType<BotSettingsService['loadTexts']>>;
type MenuOptions = Awaited<ReturnType<BotSettingsService['activeMenuOptions']>>;
type FaqEntries = Awaited<ReturnType<BotSettingsService['activeFaq']>>;

function messageNode(params: { readonly id: string; readonly text: string; readonly next?: string }): FlowNodeData {
  return { id: params.id, type: 'action', directMessage: params.text, ...(params.next ? { next: params.next } : {}) };
}

function optionTarget(params: { readonly action: string; readonly optionNodeId: string }): string {
  if (params.action === MENU_OPTION_ACTION.HUMAN) return HANDOFF_NODE;
  if (params.action === MENU_OPTION_ACTION.TEXT_REPLY) return params.optionNodeId;
  return NOT_READY_NODE;
}

export function buildMenuNodes(params: { readonly texts: Texts; readonly options: MenuOptions; readonly faq: FaqEntries }): Record<string, FlowNodeData> {
  const nodes: Record<string, FlowNodeData> = {};
  const byAnswer: Record<string, string> = {};
  const byKeyword: Record<string, string> = Object.fromEntries(HANDOFF_KEYWORDS.map((keyword) => [keyword, HANDOFF_NODE]));
  const options: [string, string][] = [];
  const optionDetails: NonNullable<FlowNodeData['optionDetails']> = {};
  params.options.forEach((option, index) => {
    const optionId = options.some(([id]) => id === option.action) ? `${option.action}_${index}` : option.action;
    const optionNodeId = `option_${index}`;
    options.push([optionId, option.title]);
    if (option.description) optionDetails[optionId] = { description: option.description };
    byAnswer[optionId] = optionTarget({ action: option.action, optionNodeId });
    if (option.action === MENU_OPTION_ACTION.TEXT_REPLY) nodes[optionNodeId] = messageNode({ id: optionNodeId, text: option.replyText, next: MENU_NODE });
  });
  params.faq.forEach((entry, index) => {
    const nodeId = `faq_entry_${index}`;
    nodes[nodeId] = messageNode({ id: nodeId, text: entry.answer, next: MENU_NODE });
    for (const keyword of entry.keywords) byKeyword[keyword] = nodeId;
  });
  nodes[MENU_NODE] = {
    id: MENU_NODE, type: 'menu', question: params.texts.menu_prompt, listButtonLabel: params.texts.menu_button,
    options, optionDetails, fallbackMessage: params.texts.fallback, next: { byAnswer, byKeyword, default: MENU_NODE },
  };
  nodes[NOT_READY_NODE] = messageNode({ id: NOT_READY_NODE, text: NOT_READY_TEXT, next: MENU_NODE });
  nodes[HANDOFF_NODE] = { id: HANDOFF_NODE, type: 'action', actionKind: 'handoff' };
  return nodes;
}

export type EnsureStarterFlowsParams = {
  readonly whatsapp: WhatsAppModule;
  readonly botSettings: BotSettingsService;
  readonly tenantId: string;
};

// Idempotent: only creates the graphs that do not exist yet, so edits made in the panel are kept.
export async function ensureStarterFlows(params: EnsureStarterFlowsParams): Promise<void> {
  const flows = params.whatsapp.module.flows;
  if (!flows) return;
  const companyId = params.tenantId;
  const [texts, options, faq] = await Promise.all([
    params.botSettings.loadTexts({ tenantId: companyId }),
    params.botSettings.activeMenuOptions({ tenantId: companyId }),
    params.botSettings.activeFaq({ tenantId: companyId }),
  ]);
  const graphs = [
    { key: FLOW_KEY.MAIN, label: 'Boas-vindas', startNodeId: 'welcome',
      nodes: { welcome: messageNode({ id: 'welcome', text: texts.welcome, next: `flow:${FLOW_KEY.MENU}` }) } },
    { key: FLOW_KEY.MENU, label: 'Menu principal', startNodeId: MENU_NODE, nodes: buildMenuNodes({ texts, options, faq }) },
    { key: FLOW_KEY.RELEASED, label: 'Devolvida pela equipe', startNodeId: 'released',
      nodes: { released: messageNode({ id: 'released', text: texts.released_by_staff, next: `flow:${FLOW_KEY.MENU}` }) } },
  ];
  await Promise.all(graphs.map(async (graph) => {
    if (await flows.get.execute({ companyId, key: graph.key })) return;
    await flows.create.execute({ companyId, ...graph });
  }));
}
