// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CommunityAuthorPort, Post } from '@adatechnology/content-contracts';
import type { ModuleRouteTable } from '@adatechnology/module-http';

import type { Database } from '@/infra/database/connection';

import { applyCommunityAudit } from './communityAudit';
import { applyCommunityRateLimits } from './communityRateLimit';

type GuardParams = {
  readonly routes: ModuleRouteTable;
  readonly database: Database;
  readonly communityAuthor: CommunityAuthorPort;
  readonly loadPost: (params: { readonly companyId: string; readonly id: string }) => Promise<Post>;
};

// The limiter is the outermost wrapper: a throttled request answers 429 before the audit reads the author or the post.
export function applyCommunityGuards(params: GuardParams): ModuleRouteTable {
  const audited = applyCommunityAudit({ routes: params.routes, database: params.database, communityAuthor: params.communityAuthor, loadPost: params.loadPost });
  return applyCommunityRateLimits({ routes: audited, communityAuthor: params.communityAuthor });
}
