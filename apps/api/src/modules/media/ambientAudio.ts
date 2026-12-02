// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SiteSettings } from '@/infra/database/schema';
import { DomainError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

import { buildTenantMediaUrl } from './mediaUrl';

export const MAXIMUM_AMBIENT_AUDIO_BYTES = 8 * 1024 * 1024;

export class AmbientAudioNotAllowedError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.AMBIENT_AUDIO_NOT_ALLOWED, message: 'Use um áudio MP3, M4A, AAC, OGG, Opus ou WAV', status: 415 });
  }
}

export class AmbientAudioTooLargeError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.AMBIENT_AUDIO_TOO_LARGE, message: 'O áudio pode ter no máximo 8 MB', status: 413 });
  }
}

const ASCII = new TextDecoder('latin1');
const tagAt = (bytes: Uint8Array, start: number, length: number): string => ASCII.decode(bytes.slice(start, start + length));

// The type comes from the bytes (never the filename or declared type): ID3/MPEG frame, ADTS, MP4 container, Ogg, RIFF WAVE.
export function detectAudioMime(bytes: Uint8Array): string | undefined {
  if (tagAt(bytes, 0, 3) === 'ID3') return 'audio/mpeg';
  const first = bytes[0] ?? 0;
  const second = bytes[1] ?? 0;
  if (first === 0xff && (second & 0xf6) === 0xf0) return 'audio/aac';
  if (first === 0xff && (second & 0xe0) === 0xe0 && (second & 0x06) !== 0) return 'audio/mpeg';
  if (tagAt(bytes, 0, 4) === 'OggS') return 'audio/ogg';
  if (tagAt(bytes, 0, 4) === 'RIFF' && tagAt(bytes, 8, 4) === 'WAVE') return 'audio/wav';
  if (tagAt(bytes, 4, 4) === 'ftyp') return 'audio/mp4';
  return undefined;
}

export function classifyAmbientAudio(bytes: Uint8Array): { readonly mime: string; readonly bytes: Uint8Array } {
  if (bytes.byteLength > MAXIMUM_AMBIENT_AUDIO_BYTES) throw new AmbientAudioTooLargeError();
  const mime = detectAudioMime(bytes);
  if (!mime) throw new AmbientAudioNotAllowedError();
  return { mime, bytes };
}

// Sets (or drops) the company's own track without touching the other ambient settings.
export function withAudioId(params: { readonly settings: SiteSettings; readonly audioId: string | undefined }): SiteSettings {
  const { audioId: _previous, ...rest } = params.settings.ambientSound ?? { isEnabled: false };
  return { ...params.settings, ambientSound: { ...rest, ...(params.audioId ? { audioId: params.audioId } : {}) } };
}

export function buildAmbientAudioUrl(params: { readonly slug: string; readonly audioId: string | undefined }): string | null {
  return params.audioId ? buildTenantMediaUrl({ slug: params.slug, mediaId: params.audioId }) : null;
}
