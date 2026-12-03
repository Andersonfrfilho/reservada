// Copyright (c) 2026 Ada Technology — Reservada. Proprietary, all rights reserved.
// Waits until the latest deployment of one Railway service settles; `railway up --ci` returns when the build ends, before the health check.
import { spawnSync } from 'node:child_process';

type DeploymentStatus = { readonly id: string; readonly status: string };
type StatusPayload = {
  readonly environments: { readonly edges: readonly { readonly node: { readonly name: string; readonly serviceInstances: { readonly edges: readonly { readonly node: { readonly serviceName: string; readonly latestDeployment: DeploymentStatus | null } }[] } } }[] };
};

const SUCCESS_STATUS = 'SUCCESS';
const FAILED_STATUSES: ReadonlySet<string> = new Set(['FAILED', 'CRASHED', 'REMOVED']);
const POLL_INTERVAL_MS = 10_000;
const TIMEOUT_MS = 10 * 60_000;

function readLatestDeployment(params: { readonly service: string; readonly environment: string }): DeploymentStatus | null {
  const result = spawnSync('railway', ['status', '--json'], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`railway status failed: ${result.stderr.trim()}`);
  const payload = JSON.parse(result.stdout) as StatusPayload;
  const environment = payload.environments.edges.find((edge) => edge.node.name === params.environment);
  const instance = environment?.node.serviceInstances.edges.find((edge) => edge.node.serviceName === params.service);
  if (!instance) throw new Error(`service ${params.service} not found in environment ${params.environment}`);
  return instance.node.latestDeployment;
}

export async function waitForRailwayDeploy(params: { readonly service: string; readonly environment: string }): Promise<void> {
  const deadline = Date.now() + TIMEOUT_MS;
  while (Date.now() < deadline) {
    const deployment = readLatestDeployment(params);
    console.log(`${params.service}: ${deployment?.status ?? 'no deployment'}`);
    if (deployment?.status === SUCCESS_STATUS) return;
    if (deployment && FAILED_STATUSES.has(deployment.status)) throw new Error(`${params.service} deployment ${deployment.id} ended ${deployment.status}`);
    await Bun.sleep(POLL_INTERVAL_MS);
  }
  throw new Error(`${params.service} did not settle within ${TIMEOUT_MS / 60_000} minutes`);
}

if (import.meta.main) {
  const [service, environment] = process.argv.slice(2);
  if (!service || !environment) throw new Error('usage: bun scripts/ci/waitForRailwayDeploy.ts <service> <environment>');
  await waitForRailwayDeploy({ service, environment });
}
