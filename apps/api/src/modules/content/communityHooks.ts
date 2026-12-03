// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { COMMUNITY_MODERATION, POST_ORIGIN, buildPostPath, type CommunityPostReviewedEvent, type CommunityPostSubmittedEvent, type ContentHooks, type Post, type PostReportedEvent } from '@adatechnology/content-contracts';
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { auditEvents, guestAccounts } from '@/infra/database/schema';
import { MAIL_TEMPLATE_KEY } from '@/modules/mail/mail.constant';
import type { MailService } from '@/modules/mail/mail.service';
import { PANEL_LINK, STAFF_NOTIFICATION_CATEGORY } from '@/modules/notification/staffNotification.constant';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import type { CommunityImagePurger } from './communityImagePurge.service';
import { NEWS_BASE_PATH } from './contentModule';

const logger = createLogger('content-community');
const ACCOUNT_PATH = '/conta';
const MY_STORIES_PATH = `${ACCOUNT_PATH}?aba=historias`;
const NO_NOTE_TEXT = 'A equipe não deixou um recado.';
export const COMMUNITY_REVIEW_AUDIT_ACTION = 'content.community.reviewed';
export const COMMUNITY_AUDIT_ORIGIN = 'panel';

type RejectedWording = { readonly decisionTitle: string; readonly decisionText: string };

// Repeated saves collapse into one notice per hour; a resubmission after a rejection in a later hour notifies again.
const SUBMISSION_NOTICE_WINDOW_MILLISECONDS = 60 * 60_000;

const REJECTED_WORDING = {
  rejectedPost: { decisionTitle: 'Seu post não foi publicado', decisionText: 'A equipe analisou a sua história e não pôde publicá-la desta vez.' },
  rejectedRevision: { decisionTitle: 'Sua edição não foi publicada', decisionText: 'A equipe analisou a sua edição e não pôde publicá-la; o post continua como estava.' },
  unpublished: { decisionTitle: 'Seu post foi retirado do ar', decisionText: 'A equipe retirou a sua história do blog.' },
} as const satisfies Record<string, RejectedWording>;

type Dependencies = {
  readonly database: Database;
  readonly notifyStaff: NotifyStaff;
  readonly mail: Pick<MailService, 'sendGuestAccountNotice' | 'siteUrl'>;
  readonly imagePurger?: CommunityImagePurger;
  readonly loadPost: (params: { readonly companyId: string; readonly id: string }) => Promise<Post>;
};

function describeSubmission(event: CommunityPostSubmittedEvent): string {
  const isPublishedDirectly = event.moderation === COMMUNITY_MODERATION.AFTER;
  if (event.kind === 'revision') return isPublishedDirectly ? 'Post de hóspede editado' : 'Edição de post aguardando aprovação';
  return isPublishedDirectly ? 'Novo post de hóspede publicado' : 'Novo post de hóspede aguardando aprovação';
}

function pickRejectedWording(event: CommunityPostReviewedEvent): RejectedWording {
  if (event.decision === 'unpublished') return REJECTED_WORDING.unpublished;
  return event.target === 'revision' ? REJECTED_WORDING.rejectedRevision : REJECTED_WORDING.rejectedPost;
}

// Ids only travel in events and keys; the address is resolved by the notification module at delivery and never logged.
export function buildCommunityContentHooks(dependencies: Dependencies): ContentHooks {
  const { database, mail } = dependencies;

  async function recordReviewAudit(event: CommunityPostReviewedEvent): Promise<void> {
    await database.insert(auditEvents).values({
      tenantId: event.companyId, actorKind: 'staff', actorId: event.actorUserId, action: COMMUNITY_REVIEW_AUDIT_ACTION,
      targetKind: 'content_post', targetId: event.postId,
      metadata: { decision: event.decision, target: event.target, statusBefore: event.statusBefore, statusAfter: event.statusAfter, origin: COMMUNITY_AUDIT_ORIGIN },
    });
  }

  async function mailAuthor(event: CommunityPostReviewedEvent): Promise<void> {
    const isApproved = event.decision === 'approved';
    if (!isApproved && event.decision !== 'rejected' && event.decision !== 'unpublished') return;
    const [account] = await database.select({ name: guestAccounts.name, email: guestAccounts.email }).from(guestAccounts)
      .where(and(eq(guestAccounts.id, event.authorAccountId), eq(guestAccounts.tenantId, event.companyId)));
    if (!account?.email) return;
    const post = await dependencies.loadPost({ companyId: event.companyId, id: event.postId });
    const variables = { guestFirstName: account.name.trim().split(/\s+/)[0] ?? account.name, postTitle: post.title };
    const postUrl = mail.siteUrl(buildPostPath({ basePath: NEWS_BASE_PATH, shortId: post.shortId, slug: post.slug }));
    const accountUrl = mail.siteUrl(ACCOUNT_PATH);
    await mail.sendGuestAccountNotice({
      tenantId: event.companyId, accountId: event.authorAccountId,
      templateKey: isApproved ? MAIL_TEMPLATE_KEY.GUEST_COMMUNITY_POST_APPROVED : MAIL_TEMPLATE_KEY.GUEST_COMMUNITY_POST_REJECTED,
      variables: isApproved ? variables : { ...variables, ...pickRejectedWording(event), reviewNote: post.reviewNote?.trim() || NO_NOTE_TEXT },
      buttons: isApproved
        ? [{ label: 'Ver o post publicado', url: postUrl }, { label: 'Ver minha conta', url: accountUrl }]
        : [{ label: 'Ver minhas histórias', url: mail.siteUrl(MY_STORIES_PATH) }, { label: 'Ver minha conta', url: accountUrl }],
      dedupeKey: `mail:community-${event.decision}:${post.id}:${post.updatedAt}`,
    });
  }

  async function purgeAuthorImages(post: Post): Promise<void> {
    if (!dependencies.imagePurger || post.origin !== POST_ORIGIN.COMMUNITY || !post.authorAccountId) return;
    try {
      await dependencies.imagePurger.purgeUnreferencedImages({ companyId: post.companyId, accountId: post.authorAccountId });
    } catch (error) {
      logger.warn('community image purge failed', { postId: post.id, error: describeError(error) });
    }
  }

  return {
    onPostChanged: (event) => purgeAuthorImages(event.post),
    onCommunityPostSubmitted: async (event) => {
      const isWaiting = event.moderation === COMMUNITY_MODERATION.BEFORE;
      await dependencies.notifyStaff({
        tenantId: event.companyId, category: STAFF_NOTIFICATION_CATEGORY.CONTENT, title: describeSubmission(event),
        message: isWaiting ? 'Abra a moderação para aprovar ou recusar.' : 'Veja o post na moderação do blog.',
        link: isWaiting ? PANEL_LINK.NEWS_PENDING_REVIEW : PANEL_LINK.NEWS_COMMUNITY,
        dedupeKey: `content:submitted:${event.postId}:${event.kind}:${Math.floor(Date.now() / SUBMISSION_NOTICE_WINDOW_MILLISECONDS)}`,
      });
    },
    onCommunityPostReviewed: async (event) => {
      const results = await Promise.allSettled([recordReviewAudit(event), mailAuthor(event)]);
      for (const result of results) {
        if (result.status === 'rejected') logger.warn('community review follow-up failed', { postId: event.postId, decision: event.decision, error: describeError(result.reason) });
      }
    },
    onPostReported: async (event: PostReportedEvent) => {
      await dependencies.notifyStaff({
        tenantId: event.companyId, category: STAFF_NOTIFICATION_CATEGORY.CONTENT, title: 'Nova denúncia em post de hóspede',
        message: 'Abra a moderação do blog para analisar.', link: PANEL_LINK.NEWS_COMMUNITY, dedupeKey: `content:reported:${event.postId}`,
      });
    },
  };
}
