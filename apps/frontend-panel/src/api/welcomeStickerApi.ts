// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type StickerSendMode = 'first_contact' | 'every_session';

export type StickerStyle = 'light' | 'outline' | 'original' | 'avatar';

export type WelcomeSticker = {
  isEnabled: boolean;
  sendMode: StickerSendMode;
  style: StickerStyle;
  hasLightVariant: boolean;
  // The robot's persona: the name in `{{assistantName}}` and the picture the sticker is drawn from.
  assistantName: string;
  assistantAvatarUrl: string | null;
  // The cut-out figure that peeks from the site's WhatsApp button, and whether that peek is on.
  assistantFigureUrl: string | null;
  isFabPeekEnabled: boolean;
  // `null` while the company has no logo or symbol to draw the sticker from.
  previewUrl: string | null;
  generatedAt: string | null;
};

export type WelcomeStickerInput = { isEnabled: boolean; sendMode: StickerSendMode; style: StickerStyle; assistantName?: string; isFabPeekEnabled?: boolean };

export function getWelcomeSticker(): Promise<WelcomeSticker> { return request('/bot/welcome-sticker'); }
export function saveWelcomeSticker(input: WelcomeStickerInput): Promise<WelcomeSticker> {
  return request('/bot/welcome-sticker', { method: 'PUT', body: input });
}
export function regenerateWelcomeSticker(): Promise<WelcomeSticker> {
  return request('/bot/welcome-sticker/regenerate', { method: 'POST' });
}
