// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import type { ContentModule } from '@adatechnology/content-module';

import type { Application } from '@/app';
import { environment } from '@/config/environment';
import { GuestCommunityAuthor } from '@/modules/content/communityAuthor.adapter';
import { buildCommunityContentHooks } from '@/modules/content/communityHooks';
import { createReservadaContentModule } from '@/modules/content/contentModule';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';

import type { Database } from '../connection';
import { DEMO_GUESTS } from './demoCommunityContent.constant';
import { createDemoCommunityGuests } from './demoCommunityGuests';
import { seedDemoCommunityPosts, type DemoCommunityPostsResult } from './demoCommunityPosts';
import { DEMO_NOTIFICATION_DEDUPE_PREFIX } from './demoData.constant';

const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const MODERATION_BEFORE = 'before';

// Same module and hooks as the running app, but the notices carry the demo marker (so clear finds them) and nothing is mailed to the fictional guests.
function createDemoContentModule(params: { readonly database: Database; readonly notifyStaff: NotifyStaff }): ContentModule {
  const author = new GuestCommunityAuthor(params.database, { authenticate: async () => undefined });
  const notifyStaff: NotifyStaff = (notice) => params.notifyStaff({ ...notice, dedupeKey: `${DEMO_NOTIFICATION_DEDUPE_PREFIX}${notice.dedupeKey ?? `community:${randomUUID()}`}` });
  const content: ContentModule = createReservadaContentModule({
    database: params.database, environment, communityAuthor: author,
    hooks: buildCommunityContentHooks({
      database: params.database, notifyStaff, mail: { sendGuestAccountNotice: async () => undefined, siteUrl: (path) => path },
      loadPost: (post) => content.useCases.getPost.execute(post),
    }),
  });
  return content;
}

// Pending and revision states only exist when posts wait for the team: the company's own mode is put back when done.
async function withModerationBeforePublishing<TResult>(params: { readonly content: ContentModule; readonly tenantId: string; readonly run: () => Promise<TResult> }): Promise<TResult> {
  const { getContentSettings, updateContentSettings } = params.content.useCases;
  const original = await getContentSettings?.execute({ companyId: params.tenantId });
  if (!original || !updateContentSettings || original.communityModeration === MODERATION_BEFORE) return params.run();
  await updateContentSettings.execute({ companyId: params.tenantId, input: { ...original, communityModeration: MODERATION_BEFORE } });
  try {
    return await params.run();
  } finally {
    await updateContentSettings.execute({ companyId: params.tenantId, input: original });
  }
}

export type DemoCommunityResult = DemoCommunityPostsResult & { readonly guests: number };

// Fictional guests with a finished stay write posts in every state the moderation screen shows; `demoClear` removes all of it.
export async function seedDemoCommunity(params: { readonly application: Application; readonly database: Database; readonly tenantId: string; readonly staffId: string | undefined }): Promise<DemoCommunityResult> {
  const { database, tenantId } = params;
  const content = createDemoContentModule({ database, notifyStaff: params.application.services.notifyStaff });
  const authors = await createDemoCommunityGuests({ database, tenantId, staffId: params.staffId, specs: DEMO_GUESTS });
  const posts = await withModerationBeforePublishing({
    content, tenantId,
    run: () => seedDemoCommunityPosts({ useCases: content.useCases, tenantId, staffId: params.staffId ?? NIL_UUID, authors }),
  });
  return { ...posts, guests: authors.length };
}
