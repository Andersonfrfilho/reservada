// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FlowNodeData } from '@adatechnology/meta-whatsapp-contracts';

import { BOT_LABEL_KEY_BY_TITLE } from '@/modules/bot/shared/botLabels.constant';
import { botTextVariable } from '@/modules/notification/templates.constant';

import type { BotFlowGraph } from './flowNodes';

function localized(title: string): string {
  const key = BOT_LABEL_KEY_BY_TITLE.get(title);
  return key ? `{{${botTextVariable(key)}}}` : title;
}

function localizeNode(node: FlowNodeData): FlowNodeData {
  const displayText = node.actionParams?.['displayText'];
  return {
    ...node,
    ...(node.options ? { options: node.options.map(([id, title]) => [id, localized(title)] as [string, string]) } : {}),
    ...(node.listButtonLabel ? { listButtonLabel: localized(node.listButtonLabel) } : {}),
    ...(typeof displayText === 'string' && node.actionParams ? { actionParams: { ...node.actionParams, displayText: localized(displayText) } } : {}),
  };
}

// The graphs are written with the Portuguese button labels; each known label becomes `{{botText_label_…}}`, so the contact's language picks the title at send time.
export function localizeGraphLabels(graph: BotFlowGraph): BotFlowGraph {
  return { ...graph, nodes: Object.fromEntries(Object.entries(graph.nodes).map(([nodeId, node]) => [nodeId, localizeNode(node)])) };
}
