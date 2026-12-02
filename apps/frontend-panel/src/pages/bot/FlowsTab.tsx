// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import '@adatechnology/conversations-ui/styles.css';
import { FlowsWorkspace, type FlowGraphData, type FlowLivePositionInput, type FlowsWorkspaceApi } from '@adatechnology/conversations-ui/flows';

import { request } from '@/api/http';

import '@/styles/conversations.css';

import { FLOW_LABEL_EXAMPLES } from './flowLabelExamples';
import { FlowTimeoutCard } from './FlowTimeoutCard';

const ROOT_FLOW_KEY = 'main';
// Example value of each `{{variable}}` that appears in a button or list label, so the editor measures the label the contact will read.
const VARIABLE_EXAMPLES = { nameButtonTitle: 'Maria Aparecida', botText_menu_button: 'Ver opções', botText_language_button: 'Language / Idioma', ...FLOW_LABEL_EXAMPLES } as const;
const flowPath = (key: string): string => `/flows/${encodeURIComponent(key)}`;

// Create and delete are left out: the bot's actions are wired to the seeded flow keys.
const FLOWS_API: FlowsWorkspaceApi = {
  async getGraphs() {
    const summaries = await request<{ key: string }[]>('/flows');
    const graphs = await Promise.all(summaries.map((summary) => request<FlowGraphData>(flowPath(summary.key))));
    return Object.fromEntries(graphs.map((graph) => [graph.key, graph]));
  },
  async saveGraph(key, graph) {
    await request(flowPath(key), { method: 'PUT', body: { graph, expectedVersion: graph.version } });
  },
  getLivePositions: () => request<FlowLivePositionInput[]>('/flows/live-positions'),
};

export function FlowsTab(): ReactNode {
  return (
    <>
      <FlowTimeoutCard />
      <div className="reservada-flows sdk-panel">
      <FlowsWorkspace api={FLOWS_API} rootFlowKey={ROOT_FLOW_KEY} variableExamples={VARIABLE_EXAMPLES} />
      </div>
    </>
  );
}
