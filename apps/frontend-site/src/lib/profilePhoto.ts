// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const ACCEPTED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const PHOTO_SIDE = 512;
const PHOTO_QUALITY = 0.88;

export class ProfilePhotoError extends Error {
  constructor(readonly reason: 'not-image' | 'unreadable') {
    super(reason);
  }
}

export function isAcceptedPhotoType(type: string): boolean {
  return ACCEPTED_TYPES.has(type);
}

// Crops the picture to a centred square and scales it to 512 px as a JPEG: phone photos are many megabytes and carry location in their metadata,
// neither of which an avatar needs. The server still checks the bytes again.
export async function prepareProfilePhoto(file: File): Promise<Blob> {
  if (!isAcceptedPhotoType(file.type)) throw new ProfilePhotoError('not-image');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new ProfilePhotoError('unreadable');
  }
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const target = Math.min(PHOTO_SIDE, side);
    const canvas = document.createElement('canvas');
    canvas.width = target;
    canvas.height = target;
    const context = canvas.getContext('2d');
    if (!context) throw new ProfilePhotoError('unreadable');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, target, target);
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, target, target);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', PHOTO_QUALITY));
    if (!blob) throw new ProfilePhotoError('unreadable');
    return blob;
  } finally {
    bitmap.close();
  }
}
