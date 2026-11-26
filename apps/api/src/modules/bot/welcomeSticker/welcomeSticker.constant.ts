// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const STICKER_MODE = { FIRST_CONTACT: 'first_contact', EVERY_SESSION: 'every_session' } as const;
export type StickerMode = (typeof STICKER_MODE)[keyof typeof STICKER_MODE];

export const STICKER_MODES: readonly StickerMode[] = [STICKER_MODE.FIRST_CONTACT, STICKER_MODE.EVERY_SESSION];

// Defaults while the company has never touched the setting: on, once per contact.
export const DEFAULT_STICKER_SETTINGS = { isEnabled: true, sendMode: STICKER_MODE.FIRST_CONTACT } as const;

// WhatsApp Cloud API: static WebP, exactly 512 × 512, at most 100 KB, transparent background.
export const STICKER_SIDE = 512;
export const MAXIMUM_STICKER_BYTES = 100 * 1024;
// Transparent margin so the art never touches the edge, where the app rounds and crops the preview.
export const STICKER_MARGIN = 28;
// A logo wider than this is unreadable in a square, so the symbol is used when the company has one.
export const WIDE_LOGO_RATIO = 1.5;
// Bump when the drawing rules change: stored stickers are then drawn again from the same brand image.
export const STICKER_RENDER_VERSION = 'v1';
