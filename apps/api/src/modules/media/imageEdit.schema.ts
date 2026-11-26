// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ValidationError } from '@/shared/errors/AppError';

const unit = z.number().min(0).max(1);
const adjustment = z.number().int().min(-100).max(100);

// Metadata produced by @adatechnology/image-editor-ui; validated at the boundary because it is stored and handed back to the editor.
export const imageEditSchema = z.object({
  version: z.literal(1),
  sourceSize: z.object({ width: z.number().int().positive().max(20_000), height: z.number().int().positive().max(20_000) }),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  isFlippedHorizontally: z.boolean(),
  isFlippedVertically: z.boolean(),
  crop: z.object({ x: unit, y: unit, width: unit, height: unit }),
  presetId: z.string().max(40),
  adjustments: z.object({ brightness: adjustment, contrast: adjustment }),
  focalPoint: z.object({ x: unit, y: unit }),
  altText: z.string().max(300),
});
export type ImageEdit = z.infer<typeof imageEditSchema>;

export function parseImageEdit(raw: unknown): ImageEdit {
  if (typeof raw !== 'string') throw new ValidationError('Envie os dados da edição no campo "edit"');
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new ValidationError('Os dados da edição não são um JSON válido');
  }
  const parsed = imageEditSchema.safeParse(json);
  if (!parsed.success) throw new ValidationError('Os dados da edição são inválidos');
  return parsed.data;
}
