// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ContentSettings } from '@adatechnology/content-contracts';
import type { ModuleRoute, ModuleRouteTable } from '@adatechnology/module-http';

import type { Database } from '@/infra/database/connection';
import { auditEvents } from '@/infra/database/schema';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { CONTENT_ADMIN_AUDIT_ACTION, CONTENT_ADMIN_AUDIT_ORIGIN, CONTENT_ADMIN_AUDIT_TARGET_KIND, CONTENT_ADMIN_OPERATION } from './contentAdminAudit.constant';

const logger = createLogger('content-admin-audit');
const FIRST_SUCCESS_STATUS = 200;
const LAST_SUCCESS_STATUS = 299;

type LoadSettings = (params: { readonly companyId: string }) => Promise<ContentSettings>;
type Actor = { readonly companyId: string; readonly userId: string };
type SettingsValues = Pick<ContentSettings, 'communityModeration' | 'communityDailyLimit' | 'maxImagesPerPost'>;

function pickSettings(settings: ContentSettings | undefined): SettingsValues | null {
  if (!settings) return null;
  return { communityModeration: settings.communityModeration, communityDailyLimit: settings.communityDailyLimit, maxImagesPerPost: settings.maxImagesPerPost };
}

function readData(body: unknown): Record<string, unknown> | undefined {
  return (body as { data?: Record<string, unknown> } | undefined)?.data;
}

async function loadBestEffort(loadSettings: LoadSettings, companyId: string): Promise<ContentSettings | undefined> {
  try {
    return await loadSettings({ companyId });
  } catch {
    return undefined;
  }
}

async function record(params: { readonly database: Database; readonly actor: Actor; readonly action: string; readonly targetKind: string; readonly targetId: string; readonly ip: string | undefined; readonly metadata: Record<string, unknown> }): Promise<void> {
  await params.database.insert(auditEvents).values({
    tenantId: params.actor.companyId, actorKind: 'staff', actorId: params.actor.userId, action: params.action,
    targetKind: params.targetKind, targetId: params.targetId, ...(params.ip ? { ip: params.ip } : {}),
    metadata: { origin: CONTENT_ADMIN_AUDIT_ORIGIN, ...params.metadata },
  });
}

// Staff writes that change how guests are moderated: actor from the auth context; ids and the three settings values only.
export function applyContentAdminAudit(params: { readonly routes: ModuleRouteTable; readonly database: Database; readonly loadSettings: LoadSettings }): ModuleRouteTable {
  return params.routes.map((route): ModuleRoute => {
    const isSettings = route.operationId === CONTENT_ADMIN_OPERATION.UPDATE_SETTINGS;
    const isResolve = route.operationId === CONTENT_ADMIN_OPERATION.RESOLVE_REPORT;
    if (!isSettings && !isResolve) return route;
    return {
      ...route,
      handler: async (context) => {
        const actor = context.auth?.userId ? { companyId: context.auth.companyId, userId: context.auth.userId } : undefined;
        const before = isSettings && actor ? await loadBestEffort(params.loadSettings, actor.companyId) : undefined;
        const result = await route.handler(context);
        const status = 'status' in result ? result.status : 0;
        if (!actor || status < FIRST_SUCCESS_STATUS || status > LAST_SUCCESS_STATUS) return result;
        try {
          const data = result.kind === 'json' ? readData(result.body) : undefined;
          if (isSettings) {
            await record({
              database: params.database, actor, action: CONTENT_ADMIN_AUDIT_ACTION.SETTINGS_UPDATED, targetKind: CONTENT_ADMIN_AUDIT_TARGET_KIND.SETTINGS, targetId: actor.companyId,
              ip: context.ip, metadata: { before: pickSettings(before), after: pickSettings(data as ContentSettings | undefined) },
            });
          } else {
            const postId = typeof data?.['postId'] === 'string' ? data['postId'] : null;
            await record({
              database: params.database, actor, action: CONTENT_ADMIN_AUDIT_ACTION.REPORT_RESOLVED, targetKind: CONTENT_ADMIN_AUDIT_TARGET_KIND.REPORT, targetId: context.params['id'] ?? '',
              ip: context.ip, metadata: { postId },
            });
          }
        } catch (error) {
          logger.warn('content admin audit failed', { action: route.operationId, error: describeError(error) });
        }
        return result;
      },
    };
  });
}
