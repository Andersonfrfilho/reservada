// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FlowGraphData, FlowNodeData } from '@adatechnology/meta-whatsapp-contracts';
import type { MetaWhatsAppModule } from '@adatechnology/meta-whatsapp-module';

import type { BotSettingsService } from '@/modules/bot/botSettings.service';

import { FLOW_KEY, NODE } from './flows/botFlows.constant';
import { buildFlowTexts } from './flows/flowTexts';
import { buildPackagesFlow, buildRestaurantFlow } from './flows/catalogFlows';
import type { BotFlowGraph } from './flows/flowNodes';
import {
  buildAnythingElseFlow, buildFaqEntries, buildFaqFlow, buildMainFlow, buildMenuFlow, buildReleasedFlow,
} from './flows/frontDeskFlows';
import { buildOrderFlow } from './flows/orderFlow';
import { buildReservationFlow } from './flows/reservationFlow';

export { FLOW_KEY } from './flows/botFlows.constant';

// Graphs whose start node answers FAQ keywords; `syncFaqRoutes` keeps them in step with the FAQ table.
const FAQ_ROUTED_FLOWS = [FLOW_KEY.MENU, FLOW_KEY.ANYTHING_ELSE];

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
  return [
    buildMainFlow(texts),
    buildMenuFlow({ texts, options, faq }),
    buildAnythingElseFlow({ texts, faq }),
    buildReleasedFlow(texts),
    buildFaqFlow(texts),
    buildPackagesFlow({ texts, category: 'lodging' }),
    buildPackagesFlow({ texts, category: 'event' }),
    buildRestaurantFlow(texts),
    buildOrderFlow(texts),
    buildReservationFlow(texts),
  ];
}

// Idempotent: creates only the graphs that are missing, so what was edited in the panel's flow editor is kept.
export async function ensureBotFlows(params: BotFlowSeedParams): Promise<void> {
  const { flows } = params.module;
  if (!flows) return;
  const companyId = params.tenantId;
  const graphs = await buildBotFlows(params);
  await Promise.all(graphs.map(async (graph) => {
    if (await flows.get.execute({ companyId, key: graph.key })) return;
    await flows.create.execute({ companyId, ...graph });
  }));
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

// Rewrites only the FAQ answers and their keyword routes; the rest of each graph stays as edited.
export async function syncFaqRoutes(params: BotFlowSeedParams): Promise<void> {
  const { flows } = params.module;
  if (!flows) return;
  const companyId = params.tenantId;
  const faq = buildFaqEntries(await params.botSettings.activeFaq({ tenantId: companyId }));
  await Promise.all(FAQ_ROUTED_FLOWS.map(async (key) => {
    const graph = await flows.get.execute({ companyId, key });
    if (!graph) return;
    await flows.save.execute({ companyId, graph: withFaqRoutes({ graph, faq }), expectedVersion: graph.version });
  }));
}
