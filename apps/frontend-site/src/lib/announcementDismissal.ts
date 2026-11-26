// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ANNOUNCEMENT_STORAGE_PREFIX } from './constants';
import { isPreviewMode } from '../preview/usePreviewedSite';
import { readStorage, writeStorage } from './safeStorage';

export type AnnouncementIdentity = {
  readonly title: string;
  readonly startsOn: string;
};

function hashText(text: string): string {
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(index)) | 0;
  }
  return (hash >>> 0).toString(36);
}

function buildKey(announcement: AnnouncementIdentity): string {
  return ANNOUNCEMENT_STORAGE_PREFIX + hashText(`${announcement.title}|${announcement.startsOn}`);
}

export function isAnnouncementDismissed(announcement: AnnouncementIdentity): boolean {
  if (isPreviewMode()) return false;
  return readStorage(buildKey(announcement)) === '1';
}

export function dismissAnnouncement(announcement: AnnouncementIdentity): void {
  if (!isPreviewMode()) writeStorage(buildKey(announcement), '1');
}
