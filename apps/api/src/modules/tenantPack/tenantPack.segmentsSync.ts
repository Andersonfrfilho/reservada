// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { isDeepStrictEqual } from 'node:util';

import type { SiteSegmentSetting } from '@/infra/database/schema';
import { assertSegmentPackages } from '@/modules/tenants/shared/siteSegments';
import { ValidationError } from '@/shared/errors/AppError';

import { tally, type SyncContext } from './tenantPack.types';

const IMPORT_IP = 'tenant-import';

// The pack's segments (siteSettings.segments) name their packages by `packageNames`; here, after the catalog step, the names become
// package ids of THIS company (an unknown name is an error, never another company's id). The photo of a segment is not in the pack:
// the one already stored (same segment id) is kept. Segments missing from the pack are replaced, like the rest of siteSettings.
export async function syncSegments(context: SyncContext): Promise<void> {
  const desired = context.pack.tenant.siteSettings.segments;
  if (desired === undefined) return;
  const { tenantId } = context;
  const packages = tenantId ? await context.services.packagesService.list({ tenantId }) : [];
  const stored = tenantId ? (await context.services.tenantsService.getSiteSettings(tenantId)).segments ?? [] : [];
  const segments: SiteSegmentSetting[] = desired.map(({ packageNames, ...segment }) => {
    const packageIds = tenantId ? packageNames.map((name) => {
      const found = packages.find((item) => item.name === name);
      if (!found) throw new ValidationError(`segmento ${segment.slug}: pacote "${name}" não existe no pacote da empresa`);
      return found.id;
    }) : [];
    const imageId = stored.find((item) => item.id === segment.id)?.imageId;
    return { ...segment, packageIds, ...(imageId ? { imageId } : {}) };
  });
  if (tenantId) assertSegmentPackages({ segments, companyPackageIds: new Set(packages.map((item) => item.id)) });
  const isSame = isDeepStrictEqual(JSON.parse(JSON.stringify(stored)), JSON.parse(JSON.stringify(segments)));
  tally(context, 'segments', isSame ? 'unchanged' : stored.length === 0 ? 'created' : 'updated');
  if (isSame || context.isDryRun || !tenantId) return;
  await context.services.tenantsService.mutateSiteSettings({
    tenantId, actorId: undefined, ip: IMPORT_IP, mutate: async (current) => ({ ...current, segments }),
  });
}
