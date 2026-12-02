// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

// A photo is uploaded before the post that uses it is saved; younger photos are never purged.
export const COMMUNITY_IMAGE_UPLOAD_GRACE_MILLISECONDS = 60 * 60_000;

// Posts in these statuses do not keep their photos alive (the author's copy is gone or was refused by the team).
export const UNREFERENCED_POST_STATUSES = ['archived', 'rejected'] as const;
