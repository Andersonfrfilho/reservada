// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Announcement } from '@/api/types';

export const AVISO_PREVIEW_MESSAGE_SOURCE = 'reservada-aviso-preview';
export const AVISO_PREVIEW_READY_SOURCE = 'reservada-aviso-preview-ready';

export type PreviewAnnouncement = {
  readonly title: string;
  readonly message: string;
  readonly discountText: string;
  readonly conditions: string;
  readonly buttonLabel: string;
  readonly buttonUrl: string;
  readonly startsOn: string;
};

// null = the site would show nothing (notice off or without a title), exactly the server's rule minus the date window.
export function toPreviewAnnouncement(announcement: Announcement): PreviewAnnouncement | null {
  if (!announcement.isEnabled || announcement.title.trim() === '') return null;
  const { title, message, discountText, conditions, buttonLabel, buttonUrl, startsOn } = announcement;
  return { title, message, discountText, conditions, buttonLabel, buttonUrl, startsOn: startsOn ?? '' };
}
