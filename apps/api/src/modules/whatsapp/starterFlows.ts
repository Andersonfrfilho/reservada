// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash } from 'node:crypto';

import type { FlowGraphData, FlowNodeData } from '@adatechnology/meta-whatsapp-contracts';
import type { MetaWhatsAppModule } from '@adatechnology/meta-whatsapp-module';

import type { BotSettingsService } from '@/modules/bot/botSettings.service';

import { FLOW_KEY, NODE } from './flows/botFlows.constant';
import { buildFlowTexts } from './flows/flowTexts';
import { buildPackagesFlow, buildRestaurantFlow } from './flows/catalogFlows';
import type { BotFlowGraph } from './flows/flowNodes';
import {
  buildAnythingElseFlow, buildFaqEntries, buildHumanRequestFlow, buildFaqFlow, buildMainFlow, buildMenuEntryFlow, buildMenuFlow, buildReleasedFlow,
} from './flows/frontDeskFlows';
import { buildLanguageChangedFlow, buildLanguageFlow } from './flows/languageFlows';
import { localizeGraphLabels } from './flows/localizeLabels';
import { buildMyReservationFlow } from './flows/myReservationFlow';
import { buildOrderFlow } from './flows/orderFlow';
import { buildReservationFlow } from './flows/reservationFlow';
import { buildTableFlow } from './flows/tableFlow';

export { FLOW_KEY } from './flows/botFlows.constant';

// Graphs whose start node answers FAQ keywords; `syncFaqRoutes` keeps them in step with the FAQ table.
const FAQ_ROUTED_FLOWS = [FLOW_KEY.MENU, FLOW_KEY.MENU_GUEST, FLOW_KEY.ANYTHING_ELSE];

export type BotFlowSeedParams = {
  readonly module: MetaWhatsAppModule;
  readonly botSettings: BotSettingsService;
  readonly tenantId: string;
};

async function buildBotFlows(params: BotFlowSeedParams): Promise<BotFlowGraph[]> {
  const tenantId = params.tenantId;
  const texts = buildFlowTexts();
  const [options, faq] = await Promise.all([
    params.botSettings.activeMenuOptions({ tenantId }),
    params.botSettings.activeFaq({ tenantId }),
  ]);
  const graphs = [
    buildMainFlow(texts),
    buildMenuEntryFlow(texts),
    buildMenuFlow({ texts, options, faq }),
    buildMenuFlow({ texts, options, faq, hasReservation: true }),
    buildAnythingElseFlow({ texts, faq }),
    buildReleasedFlow(texts),
    buildHumanRequestFlow(texts),
    buildLanguageFlow(texts),
    buildLanguageChangedFlow(texts),
    buildFaqFlow(texts),
    buildPackagesFlow({ texts, category: 'lodging' }),
    buildPackagesFlow({ texts, category: 'event' }),
    buildRestaurantFlow(texts),
    buildOrderFlow(texts),
    buildReservationFlow(texts),
    buildTableFlow(texts),
    buildMyReservationFlow(texts),
  ];
  return graphs.map(localizeGraphLabels);
}

// The version is the hash of what the seed writes, so any change to a graph (code, FAQ, menu options) reseeds the untouched ones on its own.
function seedVersionOf(graph: BotFlowGraph): string {
  const digest = createHash('sha256').update(JSON.stringify({ label: graph.label, startNodeId: graph.startNodeId, nodes: graph.nodes })).digest('hex');
  return `v1-${digest.slice(0, 16)}`;
}

async function seedGraph(params: { readonly module: MetaWhatsAppModule; readonly companyId: string; readonly graph: BotFlowGraph }): Promise<'created' | 'updated' | 'current' | 'edited'> {
  const { flows } = params.module;
  const { companyId, graph } = params;
  const seedVersion = seedVersionOf(graph);
  if (!(await flows?.get.execute({ companyId, key: graph.key }))) {
    await flows?.create.execute({ companyId, ...graph, seedVersion });
    return 'created';
  }
  const result = await flows?.reseed.execute({ companyId, key: graph.key, seedVersion, content: { label: graph.label, startNodeId: graph.startNodeId, nodes: graph.nodes } });
  return result?.status === 'updated' || result?.status === 'current' ? result.status : 'edited';
}

// Idempotent: creates the graphs that are missing and reseeds the ones nobody edited in the panel; an edited graph is never touched.
export async function ensureBotFlows(params: BotFlowSeedParams): Promise<void> {
  if (!params.module.flows) return;
  const companyId = params.tenantId;
  const graphs = await buildBotFlows(params);
  await Promise.all(graphs.map((graph) => seedGraph({ module: params.module, companyId, graph })));
}

export type BotFlowsEnsurer = {
  // Runs the full idempotent seed (a company imported after boot, or a boot).
  readonly seed: (tenantId: string) => Promise<void>;
  // Safety net on an inbound message: seeds only when the company has no main flow yet, once per process.
  readonly ensureOnce: (tenantId: string) => Promise<void>;
};

export function createBotFlowsEnsurer(params: Omit<BotFlowSeedParams, 'tenantId'>): BotFlowsEnsurer {
  const ready = new Map<string, Promise<void>>();
  const seed = (tenantId: string): Promise<void> => {
    const running = ensureBotFlows({ ...params, tenantId });
    ready.set(tenantId, running);
    running.catch(() => ready.delete(tenantId));
    return running;
  };
  const ensureOnce = (tenantId: string): Promise<void> => {
    const known = ready.get(tenantId);
    if (known) return known;
    const checking = (async (): Promise<void> => {
      const hasMainFlow = Boolean(await params.module.flows?.get.execute({ companyId: tenantId, key: FLOW_KEY.MAIN }));
      if (!hasMainFlow) await ensureBotFlows({ ...params, tenantId });
    })();
    ready.set(tenantId, checking);
    checking.catch(() => ready.delete(tenantId));
    return checking;
  };
  return { seed, ensureOnce };
}

function withFaqRoutes(params: { readonly graph: FlowGraphData; readonly faq: ReturnType<typeof buildFaqEntries> }): FlowGraphData {
  const { graph, faq } = params;
  const isFaqNode = (nodeId: string): boolean => nodeId.startsWith(NODE.FAQ_ENTRY_PREFIX);
  const kept = Object.fromEntries(Object.entries(graph.nodes).filter(([nodeId]) => !isFaqNode(nodeId)));
  const start = kept[graph.startNodeId];
  if (!start || typeof start.next !== 'object') return graph;
  const otherRoutes = Object.fromEntries(Object.entries(start.next.byKeyword ?? {}).filter(([, target]) => !isFaqNode(target)));
  const updatedStart: FlowNodeData = { ...start, next: { ...start.next, byKeyword: { ...otherRoutes, ...faq.routes } } };
  return { ...graph, nodes: { ...kept, ...faq.nodes, [graph.startNodeId]: updatedStart } };
}

// An untouched graph is reseeded from the current FAQ; an edited one gets only its FAQ answers and keyword routes rewritten.
export async function syncFaqRoutes(params: BotFlowSeedParams): Promise<void> {
  const { flows } = params.module;
  if (!flows) return;
  const companyId = params.tenantId;
  const seeded = (await buildBotFlows(params)).filter((graph) => (FAQ_ROUTED_FLOWS as readonly string[]).includes(graph.key));
  const faq = buildFaqEntries(await params.botSettings.activeFaq({ tenantId: companyId }));
  await Promise.all(seeded.map(async (seed) => {
    if ((await seedGraph({ module: params.module, companyId, graph: seed })) !== 'edited') return;
    const graph = await flows.get.execute({ companyId, key: seed.key });
    if (!graph) return;
    await flows.save.execute({ companyId, graph: withFaqRoutes({ graph, faq }), expectedVersion: graph.version });
  }));
}
