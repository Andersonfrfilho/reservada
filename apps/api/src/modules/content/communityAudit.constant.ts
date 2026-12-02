// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

export const COMMUNITY_GUEST_AUDIT_ORIGIN = 'guest';
export const COMMUNITY_GUEST_AUDIT_TARGET_KIND = 'content_post';

// Bump when the terms text the guest accepts at submission changes (v2: story and photos are public on the site).
export const COMMUNITY_TERMS_VERSION = '2';

export const COMMUNITY_GUEST_AUDIT_ACTION = {
  CREATED: 'content.community.created',
  UPDATED: 'content.community.updated',
  SUBMITTED: 'content.community.submitted',
  DELETED: 'content.community.deleted',
} as const;
export type CommunityGuestAuditAction = (typeof COMMUNITY_GUEST_AUDIT_ACTION)[keyof typeof COMMUNITY_GUEST_AUDIT_ACTION];

// Operation ids of the guest writes the module exposes under /community/posts.
export const COMMUNITY_GUEST_AUDITED_OPERATIONS: Readonly<Record<string, CommunityGuestAuditAction>> = {
  createCommunityPost: COMMUNITY_GUEST_AUDIT_ACTION.CREATED,
  updateOwnCommunityPost: COMMUNITY_GUEST_AUDIT_ACTION.UPDATED,
  submitCommunityPost: COMMUNITY_GUEST_AUDIT_ACTION.SUBMITTED,
  deleteOwnCommunityPost: COMMUNITY_GUEST_AUDIT_ACTION.DELETED,
};
