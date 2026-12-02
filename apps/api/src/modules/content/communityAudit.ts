// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { COMMUNITY_REVISION_STATE, POST_STATUS, type CommunityAuthorPort, type Post, type PostStatus } from '@adatechnology/content-contracts';
import type { ModuleRoute, ModuleRouteTable } from '@adatechnology/module-http';

import type { Database } from '@/infra/database/connection';
import { auditEvents } from '@/infra/database/schema';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import {
  COMMUNITY_GUEST_AUDITED_OPERATIONS, COMMUNITY_GUEST_AUDIT_ACTION, COMMUNITY_GUEST_AUDIT_ORIGIN, COMMUNITY_GUEST_AUDIT_TARGET_KIND, COMMUNITY_TERMS_VERSION, type CommunityGuestAuditAction,
} from './communityAudit.constant';

const logger = createLogger('content-community-audit');
const LAST_SUCCESS_STATUS = 299;
const FIRST_SUCCESS_STATUS = 200;

type LoadPost = (params: { readonly companyId: string; readonly id: string }) => Promise<Post>;
type Snapshot = { readonly status: PostStatus; readonly isRevisionPending: boolean };

function toSnapshot(post: Post): Snapshot {
  return { status: post.status, isRevisionPending: post.pendingRevision?.state === COMMUNITY_REVISION_STATE.PENDING };
}

function readCreatedPostId(body: unknown): string | undefined {
  const id = (body as { data?: { id?: unknown } } | undefined)?.data?.id;
  return typeof id === 'string' ? id : undefined;
}

// Best effort: the write already happened, so a failed lookup or insert is logged, never turned into an error for the guest.
async function readSnapshot(params: { readonly loadPost: LoadPost; readonly companyId: string; readonly id: string }): Promise<Snapshot | undefined> {
  try {
    return toSnapshot(await params.loadPost({ companyId: params.companyId, id: params.id }));
  } catch {
    return undefined;
  }
}

type RecordParams = {
  readonly database: Database;
  readonly action: CommunityGuestAuditAction;
  readonly companyId: string;
  readonly accountId: string;
  readonly postId: string;
  readonly ip: string | undefined;
  readonly before: Snapshot | undefined;
  readonly after: Snapshot | undefined;
};

async function recordGuestAudit(params: RecordParams): Promise<void> {
  await params.database.insert(auditEvents).values({
    tenantId: params.companyId, actorKind: 'guest', actorId: params.accountId, action: params.action,
    targetKind: COMMUNITY_GUEST_AUDIT_TARGET_KIND, targetId: params.postId, ...(params.ip ? { ip: params.ip } : {}),
    metadata: {
      origin: COMMUNITY_GUEST_AUDIT_ORIGIN, statusBefore: params.before?.status ?? null, statusAfter: params.after?.status ?? null,
      isRevisionPending: params.after?.isRevisionPending ?? false,
      ...(params.action === COMMUNITY_GUEST_AUDIT_ACTION.SUBMITTED ? { termsVersion: COMMUNITY_TERMS_VERSION } : {}),
    },
  });
}

// Guest writes go through the module routes (not the staff hooks), so the audit trail wraps them here; ids and statuses only.
export function applyCommunityAudit(params: { readonly routes: ModuleRouteTable; readonly database: Database; readonly communityAuthor: CommunityAuthorPort; readonly loadPost: LoadPost }): ModuleRouteTable {
  return params.routes.map((route): ModuleRoute => {
    const action = COMMUNITY_GUEST_AUDITED_OPERATIONS[route.operationId];
    if (!action) return route;
    return {
      ...route,
      handler: async (context) => {
        const author = await params.communityAuthor.resolveAuthor({ headers: context.headers });
        const knownId = context.params['id'];
        const before = author && knownId ? await readSnapshot({ loadPost: params.loadPost, companyId: author.companyId, id: knownId }) : undefined;
        const result = await route.handler(context);
        const status = 'status' in result ? result.status : 0;
        const isSuccess = status >= FIRST_SUCCESS_STATUS && status <= LAST_SUCCESS_STATUS;
        const postId = knownId ?? (result.kind === 'json' ? readCreatedPostId(result.body) : undefined);
        if (!author || !isSuccess || !postId) return result;
        try {
          const after = action === COMMUNITY_GUEST_AUDIT_ACTION.DELETED
            ? { status: POST_STATUS.ARCHIVED, isRevisionPending: false }
            : await readSnapshot({ loadPost: params.loadPost, companyId: author.companyId, id: postId });
          await recordGuestAudit({ database: params.database, action, companyId: author.companyId, accountId: author.accountId, postId, ip: context.ip, before, after });
        } catch (error) {
          logger.warn('guest audit failed', { postId, action, error: describeError(error) });
        }
        return result;
      },
    };
  });
}
