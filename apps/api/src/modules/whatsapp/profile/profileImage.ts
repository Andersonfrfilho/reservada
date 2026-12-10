// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ValidationError } from '@/shared/errors/AppError';

// WhatsApp takes JPEG or PNG up to 5 MB for the profile photo; the type comes from the bytes, never from the name.
export const PROFILE_PHOTO_MAXIMUM_BYTES = 5 * 1024 * 1024;

export function profilePhotoMimeOf(bytes: Uint8Array): 'image/jpeg' | 'image/png' {
  if (bytes.length > PROFILE_PHOTO_MAXIMUM_BYTES) throw new ValidationError('A foto pode ter no máximo 5 MB');
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  throw new ValidationError('Envie a foto em JPG ou PNG');
}

export async function readProfilePhoto(file: File | string | null | undefined): Promise<{ readonly bytes: Uint8Array; readonly mimeType: 'image/jpeg' | 'image/png' }> {
  if (!file || typeof file === 'string') throw new ValidationError('Envie a foto no campo "file"');
  if (file.size > PROFILE_PHOTO_MAXIMUM_BYTES) throw new ValidationError('A foto pode ter no máximo 5 MB');
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { bytes, mimeType: profilePhotoMimeOf(bytes) };
}
