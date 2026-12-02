// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatTagLabel } from '@adatechnology/content-contracts';

const STORY_TAG_LABEL = 'Nossa história';

function normalizeLabel(label: string): string {
  return label.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

// Posts carrying the story tag get the long-form reading treatment (taller hero, drop cap, pull quotes).
export function isStoryPost(post: { readonly tags: readonly string[]; readonly tagLabels?: Readonly<Record<string, string>> | undefined }): boolean {
  const storyLabel = normalizeLabel(STORY_TAG_LABEL);
  return post.tags.some((tag) => normalizeLabel(formatTagLabel(tag, post.tagLabels)) === storyLabel);
}
